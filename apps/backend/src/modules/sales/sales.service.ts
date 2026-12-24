import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { paginateArgs } from '../../common/dto/pagination.dto';
import { CreateSaleDto, RefundDto, SaleQueryDto } from './dto';
import { dec, round2, sum, ZERO } from '../../common/utils/money';

@Injectable()
export class SalesService {
  constructor(
    private prisma: PrismaService,
    private inventory: InventoryService,
    private audit: AuditService,
    private settings: SettingsService,
  ) {}

  private async nextSaleNumber(tx: Prisma.TransactionClient): Promise<string> {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const count = await tx.sale.count({
      where: { createdAt: { gte: new Date(`${today.slice(0, 4)}-${today.slice(4, 6)}-${today.slice(6, 8)}`) } },
    });
    return `S-${today}-${String(count + 1).padStart(4, '0')}`;
  }

  async create(dto: CreateSaleDto, userId: string, ip?: string) {
    // Validate items & compute totals with Decimal math
    const items = dto.items.map((item) => {
      const qty = item.qty;
      const unitPrice = dec(item.unitPrice);
      const lineDiscount = dec(item.discount ?? 0);
      const gross = unitPrice.times(qty);
      const total = gross.minus(lineDiscount);
      if (total.lt(0)) throw new BadRequestException('Line discount exceeds line total');
      return { ...item, qty, unitPrice, lineDiscount, total };
    });

    const subtotal = sum(items.map((i) => i.unitPrice.times(i.qty)));
    const lineDiscounts = sum(items.map((i) => i.lineDiscount));
    const orderDiscount = dec(dto.discount ?? 0);
    const total = round2(subtotal.minus(lineDiscounts).minus(orderDiscount));
    if (total.lt(0)) throw new BadRequestException('Discount exceeds subtotal');

    // Payments
    const payments = (dto.payments ?? []).map((p) => ({
      amount: dec(p.amount),
      method: p.method,
      note: p.note,
    }));
    const paidAmount = round2(sum(payments.map((p) => p.amount)));
    if (paidAmount.gt(total)) {
      throw new BadRequestException('Paid amount exceeds total');
    }
    const debtAmount = round2(total.minus(paidAmount));
    const hasDebt = debtAmount.gt(0);
    if (hasDebt && !dto.customerId) {
      throw new BadRequestException('Customer is required for partial payment / debt');
    }

    // Determine payment method label
    let paymentMethod: 'CASH' | 'CARD' | 'TRANSFER' | 'MIXED' = 'CASH';
    if (payments.length > 1) paymentMethod = 'MIXED';
    else if (payments.length === 1) paymentMethod = payments[0].method as any;
    else paymentMethod = hasDebt ? 'MIXED' : 'CASH';

    const sale = await this.prisma.$transaction(async (tx) => {
      // Stock check & decrement atomically per item
      for (const item of items) {
        if (!item.productId) continue; // custom/service line, no stock
        const ok = await this.inventory.decrementStock(
          tx, item.productId, item.qty,
          { type: 'SALE' }, userId,
        );
        if (!ok) {
          const p = await tx.product.findUnique({ where: { id: item.productId } });
          throw new BadRequestException(
            `Insufficient stock for "${p?.name ?? item.name}" (available: ${p?.stockQty ?? 0})`,
          );
        }
      }

      const number = await this.nextSaleNumber(tx);
      const created = await tx.sale.create({
        data: {
          number,
          customerId: dto.customerId || null,
          userId,
          subtotal,
          discount: round2(lineDiscounts.plus(orderDiscount)),
          total,
          paidAmount,
          debtAmount,
          paymentMethod,
          note: dto.note,
          items: {
            create: items.map((i) => ({
              productId: i.productId || null,
              name: i.name,
              sku: i.sku,
              qty: i.qty,
              unitPrice: i.unitPrice,
              discount: i.lineDiscount,
              total: i.total,
            })),
          },
          payments: {
            create: payments.map((p) => ({
              amount: p.amount,
              method: p.method,
              note: p.note,
              userId,
            })),
          },
        },
        include: { items: true, payments: true, customer: true },
      });

      // Create debt record if underpaid
      if (hasDebt && dto.customerId) {
        await tx.debt.create({
          data: {
            customerId: dto.customerId,
            saleId: created.id,
            description: `Sale ${created.number}`,
            amount: debtAmount,
            status: paidAmount.gt(0) ? 'PARTIALLY_PAID' : 'OPEN',
          },
        });
      }
      return created;
    });

    await this.audit.log({
      userId, action: 'CREATE', entity: 'Sale', entityId: sale.id,
      meta: { number: sale.number, total: total.toString() },
      ip,
    });
    return this.get(sale.id);
  }

  async get(id: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: {
        items: { include: { product: { select: { sku: true, barcode: true } } } },
        payments: true,
        customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
        user: { select: { firstName: true, lastName: true } },
        debts: true,
      },
    });
    if (!sale) throw new NotFoundException('Sale not found');
    return sale;
  }

  async list(query: SaleQueryDto) {
    const { skip, take, page, limit } = paginateArgs(query);
    const where: Prisma.SaleWhereInput = {
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to + 'T23:59:59') } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { number: { contains: query.search, mode: 'insensitive' } },
              { customer: { firstName: { contains: query.search, mode: 'insensitive' } } },
              { customer: { lastName: { contains: query.search, mode: 'insensitive' } } },
              { customer: { phone: { contains: query.search } } },
            ],
          }
        : {}),
    };
    const [items, total, agg] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { firstName: true, lastName: true, phone: true } },
          user: { select: { firstName: true, lastName: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.sale.count({ where }),
      this.prisma.sale.aggregate({
        where,
        _sum: { total: true, paidAmount: true, debtAmount: true },
        _count: true,
      }),
    ]);
    return {
      items,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
      summary: {
        count: agg._count,
        total: agg._sum.total ?? ZERO,
        paid: agg._sum.paidAmount ?? ZERO,
        debt: agg._sum.debtAmount ?? ZERO,
      },
    };
  }

  /** Refund items back to stock and record negative payment. */
  async refund(id: string, dto: RefundDto, userId: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: { items: true, payments: true },
    });
    if (!sale) throw new NotFoundException('Sale not found');
    if (sale.status === 'REFUNDED') throw new BadRequestException('Sale already refunded');

    // Determine refund quantities per item
    const refundMap = new Map<string, number>();
    if (dto.items?.length) {
      for (const r of dto.items) refundMap.set(r.saleItemId, r.qty);
    } else {
      for (const i of sale.items) refundMap.set(i.id, i.qty);
    }

    let refundTotal = ZERO;
    for (const [itemId, qty] of refundMap) {
      const item = sale.items.find((i) => i.id === itemId);
      if (!item) throw new BadRequestException(`Sale item ${itemId} not found`);
      if (qty > item.qty) throw new BadRequestException(`Refund qty exceeds purchased qty for ${item.name}`);
      const unitNet = dec(item.unitPrice).minus(dec(item.discount).div(item.qty));
      refundTotal = refundTotal.plus(unitNet.times(qty));
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // Restore stock
      for (const [itemId, qty] of refundMap) {
        const item = sale.items.find((i) => i.id === itemId)!;
        if (item.productId) {
          await this.inventory.incrementStock(
            tx, item.productId, qty,
            { type: 'RETURN', id: sale.id, note: `Refund for ${sale.number}` },
            userId,
          );
        }
      }
      const newStatus = dto.items?.length ? 'PARTIALLY_REFUNDED' : 'REFUNDED';
      const updated = await tx.sale.update({
        where: { id },
        data: {
          status: newStatus,
          ...(newStatus === 'REFUNDED' ? { paidAmount: ZERO, debtAmount: ZERO } : {}),
        },
      });
      // Record refund as negative payment
      await tx.payment.create({
        data: {
          saleId: id,
          amount: refundTotal.neg(),
          method: 'CASH',
          note: `Refund: ${dto.reason ?? sale.number}`,
          userId,
        },
      });
      return updated;
    });

    await this.audit.log({
      userId, action: 'REFUND', entity: 'Sale', entityId: id,
      meta: { refundTotal: refundTotal.toString(), reason: dto.reason },
    });
    return result;
  }

  /** Daily register report: sales, payments by method, refunds. */
  async registerReport(date?: string) {
    const day = date ? new Date(date) : new Date();
    const start = new Date(day); start.setHours(0, 0, 0, 0);
    const end = new Date(day); end.setHours(23, 59, 59, 999);

    const [sales, payments, refunds] = await Promise.all([
      this.prisma.sale.findMany({
        where: { createdAt: { gte: start, lte: end }, status: { not: 'REFUNDED' } },
        include: { items: true, payments: true, customer: { select: { firstName: true, lastName: true, phone: true } } },
      }),
      this.prisma.payment.groupBy({
        by: ['method'],
        where: { createdAt: { gte: start, lte: end }, amount: { gt: 0 } },
        _sum: { amount: true },
      }),
      this.prisma.payment.aggregate({
        where: { createdAt: { gte: start, lte: end }, amount: { lt: 0 } },
        _sum: { amount: true },
      }),
    ]);

    const revenue = sum(sales.filter((s) => s.status !== 'REFUNDED').map((s) => s.total));
    const paid = sum(payments.map((p) => p._sum.amount ?? ZERO));
    const byMethod = payments.map((p) => ({ method: p.method, total: p._sum.amount ?? ZERO }));

    return {
      date: start.toISOString().slice(0, 10),
      salesCount: sales.length,
      revenue,
      paid,
      debtIssued: sum(sales.map((s) => s.debtAmount)),
      refunds: refunds._sum.amount ?? ZERO,
      paymentsByMethod: byMethod,
      sales: sales.map((s) => ({
        number: s.number,
        total: s.total,
        paidAmount: s.paidAmount,
        paymentMethod: s.paymentMethod,
        createdAt: s.createdAt,
        customer: s.customer ? `${s.customer.firstName} ${s.customer.lastName}` : null,
      })),
    };
  }
}
