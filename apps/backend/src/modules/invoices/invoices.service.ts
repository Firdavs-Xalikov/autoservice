import {
  BadRequestException, Injectable, NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { AuditService } from '../audit/audit.service';
import { dec, round2, sum, ZERO } from '../../common/utils/money';
import { paginateArgs } from '../../common/dto/pagination.dto';
import {
  AddInvoicePaymentDto, CreateInvoiceDto, InvoiceQueryDto, UpdateInvoiceDto,
} from './dto';

const invoiceInclude = {
  customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
  responsible: { select: { id: true, firstName: true, lastName: true } },
  items: { include: { product: { select: { sku: true, barcode: true, stockQty: true } } } },
  payments: { include: { user: { select: { firstName: true, lastName: true } } } },
  debts: true,
  sale: { select: { id: true, number: true } },
} satisfies Prisma.InvoiceInclude;

@Injectable()
export class InvoicesService {
  constructor(
    private prisma: PrismaService,
    private inventory: InventoryService,
    private audit: AuditService,
  ) {}

  /** Convert a line price into both currencies using the invoice exchange rate. */
  private prices(dto: { currency?: string; exchangeRate?: number }, priceUsd?: number, priceUzs?: number) {
    const currency = dto.currency ?? 'UZS';
    const rate = dec(dto.exchangeRate ?? 1);
    if (currency === 'USD') {
      const usd = priceUsd != null
        ? dec(priceUsd)
        : dec(priceUzs ?? 0).div(rate.gt(0) ? rate : 1);
      return { priceUsd: round2(usd), priceUzs: round2(usd.times(rate)) };
    }
    const uzs = priceUzs != null
      ? dec(priceUzs)
      : (rate.gt(0) ? dec(priceUsd ?? 0).times(rate) : ZERO);
    return { priceUsd: round2(rate.gt(0) ? uzs.div(rate) : ZERO), priceUzs: round2(uzs) };
  }

  private computeItems(dto: CreateInvoiceDto | UpdateInvoiceDto) {
    const currency = dto.currency ?? 'UZS';
    const items = dto.items.map((i) => {
      const { priceUsd, priceUzs } = this.prices(dto, i.priceUsd, i.priceUzs);
      const qty = i.qty;
      const discount = dec(i.discount ?? 0);
      const gross = currency === 'USD'
        ? priceUsd.times(qty).minus(discount)
        : priceUzs.times(qty).minus(discount);
      const totalCur = round2(Prisma.Decimal.max(gross, ZERO));
      const rate = dec(dto.exchangeRate ?? 1);
      const totalUsd = currency === 'USD' ? totalCur : (rate.gt(0) ? round2(totalCur.div(rate)) : ZERO);
      const totalUzs = currency === 'USD' ? round2(totalCur.times(rate)) : totalCur;
      return { ...i, priceUsd, priceUzs, totalUsd, totalUzs };
    });
    const orderDiscount = dec(dto.discount ?? 0);
    const totalQty = items.reduce((a, i) => a + i.qty, 0);
    const sumUsd = sum(items.map((i) => i.totalUsd));
    const sumUzs = sum(items.map((i) => i.totalUzs));
    const rate = dec(dto.exchangeRate ?? 1);
    const discountUzs = currency === 'USD' ? round2(orderDiscount.times(rate)) : orderDiscount;
    const discountUsd = currency === 'USD' ? orderDiscount : (rate.gt(0) ? round2(orderDiscount.div(rate)) : ZERO);
    const totalUsd = round2(Prisma.Decimal.max(sumUsd.minus(discountUsd), ZERO));
    const totalUzs = round2(Prisma.Decimal.max(sumUzs.minus(discountUzs), ZERO));
    return { items, totalQty, totalUsd, totalUzs, discountUzs, discountUsd, discountCur: orderDiscount };
  }

  private async nextInvoiceNumber(tx: Prisma.TransactionClient): Promise<string> {
    const d = new Date();
    const ym = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
    const count = await tx.invoice.count({ where: { number: { startsWith: `INV-${ym}` } } });
    return `INV-${ym}-${String(count + 1).padStart(4, '0')}`;
  }

  private async nextSaleNumber(tx: Prisma.TransactionClient): Promise<string> {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const count = await tx.sale.count({
      where: { createdAt: { gte: new Date(`${today.slice(0, 4)}-${today.slice(4, 6)}-${today.slice(6, 8)}`) } },
    });
    return `S-${today}-${String(count + 1).padStart(4, '0')}`;
  }

  async create(dto: CreateInvoiceDto, userId: string) {
    if (dto.customerId) {
      const c = await this.prisma.customer.findUnique({ where: { id: dto.customerId } });
      if (!c) throw new BadRequestException('Customer not found');
    }
    const calc = this.computeItems(dto);
    const invoice = await this.prisma.invoice.create({
      data: {
        number: await this.nextInvoiceNumber(this.prisma as any),
        customerId: dto.customerId || null,
        customerName: dto.customerName || null,
        customerPhone: dto.customerPhone || null,
        contractNumber: dto.contractNumber || null,
        warehouse: dto.warehouse || 'SKLAD',
        currency: dto.currency ?? 'UZS',
        exchangeRate: dto.exchangeRate ?? 1,
        responsibleId: userId,
        discount: calc.discountCur,
        totalQty: calc.totalQty,
        totalUsd: calc.totalUsd,
        totalUzs: calc.totalUzs,
        note: dto.note,
        items: {
          create: calc.items.map((i) => ({
            productId: i.productId || null,
            name: i.name,
            nameRu: i.nameRu || null,
            nameUz: i.nameUz || null,
            sku: i.sku || null,
            article: i.article || null,
            qty: i.qty,
            priceUsd: i.priceUsd,
            priceUzs: i.priceUzs,
            discount: i.discount ?? 0,
            totalUsd: i.totalUsd,
            totalUzs: i.totalUzs,
          })),
        },
      },
      include: invoiceInclude,
    });
    await this.audit.log({ userId, action: 'CREATE', entity: 'Invoice', entityId: invoice.id, meta: { number: invoice.number } });
    return invoice;
  }

  async list(query: InvoiceQueryDto) {
    const { skip, take, page, limit } = paginateArgs(query);
    const where: Prisma.InvoiceWhereInput = {
      ...(query.status ? { status: query.status as any } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus as any } : {}),
      ...(query.warehouse ? { warehouse: query.warehouse } : {}),
      ...(query.responsibleId ? { responsibleId: query.responsibleId } : {}),
      ...(query.from || query.to
        ? { createdAt: { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to + 'T23:59:59') } : {}) } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { number: { contains: query.search, mode: 'insensitive' } },
              { contractNumber: { contains: query.search, mode: 'insensitive' } },
              { customerName: { contains: query.search, mode: 'insensitive' } },
              { customerPhone: { contains: query.search } },
              { customer: { firstName: { contains: query.search, mode: 'insensitive' } } },
              { customer: { lastName: { contains: query.search, mode: 'insensitive' } } },
              { items: { some: { name: { contains: query.search, mode: 'insensitive' } } } },
              { items: { some: { sku: { contains: query.search, mode: 'insensitive' } } } },
              { items: { some: { article: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where, skip, take, orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { firstName: true, lastName: true, phone: true } },
          responsible: { select: { firstName: true, lastName: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return { items, total, page, pages: Math.ceil(total / limit), limit };
  }

  async get(id: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: invoiceInclude });
    if (!inv) throw new NotFoundException('Invoice not found');
    return inv;
  }

  async update(id: string, dto: UpdateInvoiceDto, userId: string) {
    const inv = await this.get(id);
    if (inv.status !== 'DRAFT') throw new BadRequestException('Only draft invoices can be edited');
    const calc = this.computeItems(dto);
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
      return tx.invoice.update({
        where: { id },
        data: {
          customerId: dto.customerId || null,
          customerName: dto.customerName || null,
          customerPhone: dto.customerPhone || null,
          contractNumber: dto.contractNumber || null,
          warehouse: dto.warehouse || inv.warehouse,
          currency: dto.currency ?? inv.currency,
          exchangeRate: dto.exchangeRate ?? Number(inv.exchangeRate),
          discount: calc.discountCur,
          totalQty: calc.totalQty,
          totalUsd: calc.totalUsd,
          totalUzs: calc.totalUzs,
          note: dto.note,
          items: {
            create: calc.items.map((i) => ({
              productId: i.productId || null, name: i.name, nameRu: i.nameRu || null, nameUz: i.nameUz || null,
              sku: i.sku || null, article: i.article || null, qty: i.qty,
              priceUsd: i.priceUsd, priceUzs: i.priceUzs, discount: i.discount ?? 0,
              totalUsd: i.totalUsd, totalUzs: i.totalUzs,
            })),
          },
        },
        include: invoiceInclude,
      });
    });
    await this.audit.log({ userId, action: 'UPDATE', entity: 'Invoice', entityId: id, meta: { number: inv.number } });
    return updated;
  }

  async duplicate(id: string, userId: string) {
    const inv = await this.get(id);
    const copy = await this.prisma.invoice.create({
      data: {
        number: await this.nextInvoiceNumber(this.prisma as any),
        customerId: inv.customerId, customerName: inv.customerName, customerPhone: inv.customerPhone,
        contractNumber: inv.contractNumber, warehouse: inv.warehouse,
        currency: inv.currency, exchangeRate: inv.exchangeRate, responsibleId: userId,
        discount: inv.discount, totalQty: inv.totalQty, totalUsd: inv.totalUsd, totalUzs: inv.totalUzs,
        note: inv.note,
        items: {
          create: inv.items.map((i) => ({
            productId: i.productId, name: i.name, nameRu: i.nameRu, nameUz: i.nameUz,
            sku: i.sku, article: i.article, qty: i.qty,
            priceUsd: i.priceUsd, priceUzs: i.priceUzs, discount: i.discount,
            totalUsd: i.totalUsd, totalUzs: i.totalUzs,
          })),
        },
      },
      include: invoiceInclude,
    });
    await this.audit.log({ userId, action: 'CREATE', entity: 'Invoice', entityId: copy.id, meta: { duplicatedFrom: inv.number } });
    return copy;
  }

  /** Confirm: deduct stock, create Sale + debt atomically. */
  async confirm(id: string, userId: string) {
    const inv = await this.get(id);
    if (inv.status === 'CONFIRMED') return inv; // idempotent
    if (inv.status !== 'DRAFT') throw new BadRequestException('Only draft invoices can be confirmed');
    if (inv.isImported) {
      // Historical import: confirm bookkeeping only, no stock/finance postings
      const updated = await this.prisma.invoice.update({
        where: { id },
        data: { status: 'CONFIRMED', confirmedAt: new Date() },
        include: invoiceInclude,
      });
      await this.audit.log({ userId, action: 'CONFIRM', entity: 'Invoice', entityId: id, meta: { number: inv.number, imported: true } });
      return updated;
    }
    if (!inv.customerId && Number(inv.totalUzs) > 0) {
      // debt requires customer; allow walk-in only if fully paid later — still require customer for debt tracking
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Stock deduction
      for (const item of inv.items) {
        if (!item.productId) continue;
        const ok = await this.inventory.decrementStock(
          tx, item.productId, item.qty, { type: 'SALE', id: inv.id }, userId,
        );
        if (!ok) {
          const p = await tx.product.findUnique({ where: { id: item.productId } });
          throw new BadRequestException(`Insufficient stock for "${p?.name ?? item.name}"`);
        }
      }

      // 2. Create financial Sale record (amounts in UZS)
      const saleNumber = await this.nextSaleNumber(tx);
      const sale = await tx.sale.create({
        data: {
          number: saleNumber,
          customerId: inv.customerId,
          userId: inv.responsibleId,
          subtotal: inv.totalUzs,
          discount: ZERO,
          total: inv.totalUzs,
          paidAmount: ZERO,
          debtAmount: inv.totalUzs,
          paymentMethod: 'TRANSFER',
          note: `Invoice ${inv.number}`,
          items: {
            create: inv.items.map((i) => ({
              productId: i.productId, name: i.name, sku: i.sku, qty: i.qty,
              unitPrice: i.priceUzs, discount: ZERO, total: i.totalUzs,
            })),
          },
        },
      });

      // 3. Debt for full amount (payments will reduce it)
      let debtId: string | null = null;
      if (inv.customerId && inv.totalUzs.gt(0)) {
        const debt = await tx.debt.create({
          data: {
            customerId: inv.customerId, saleId: sale.id, invoiceId: inv.id,
            description: `Invoice ${inv.number}`, amount: inv.totalUzs, status: 'OPEN',
          },
        });
        debtId = debt.id;
      }

      // 4. Mark invoice confirmed
      const updated = await tx.invoice.update({
        where: { id: inv.id },
        data: {
          status: 'CONFIRMED', confirmedAt: new Date(), saleId: sale.id,
          debtAmount: inv.currency === 'USD' ? inv.totalUsd : inv.totalUzs,
          paymentStatus: 'UNPAID',
        },
        include: invoiceInclude,
      });
      return { updated, debtId };
    });

    await this.audit.log({ userId, action: 'CONFIRM', entity: 'Invoice', entityId: id, meta: { number: inv.number, saleId: result.updated.saleId } });
    return result.updated;
  }

  /** Cancel: reverse stock + financial postings. */
  async cancel(id: string, userId: string) {
    const inv = await this.get(id);
    if (inv.status === 'CANCELLED') return inv;
    if (inv.status === 'DRAFT') {
      const updated = await this.prisma.invoice.update({
        where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date() }, include: invoiceInclude,
      });
      await this.audit.log({ userId, action: 'CANCEL', entity: 'Invoice', entityId: id, meta: { number: inv.number } });
      return updated;
    }
    if (inv.isImported) {
      const updated = await this.prisma.invoice.update({
        where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date() }, include: invoiceInclude,
      });
      await this.audit.log({ userId, action: 'CANCEL', entity: 'Invoice', entityId: id, meta: { number: inv.number, imported: true } });
      return updated;
    }

    await this.prisma.$transaction(async (tx) => {
      // restore stock
      for (const item of inv.items) {
        if (!item.productId) continue;
        await this.inventory.incrementStock(
          tx, item.productId, item.qty,
          { type: 'INVOICE_CANCEL', id: inv.id, note: `Invoice ${inv.number} cancelled` }, userId,
        );
      }
      // reverse sale
      if (inv.saleId) {
        await tx.sale.update({
          where: { id: inv.saleId },
          data: { status: 'REFUNDED', paidAmount: ZERO, debtAmount: ZERO },
        });
        if (inv.paidAmountUzs.gt(0)) {
          await tx.payment.create({
            data: {
              saleId: inv.saleId, invoiceId: inv.id, customerId: inv.customerId,
              amount: inv.paidAmountUzs.neg(), method: 'CASH', userId,
              note: `Refund — invoice ${inv.number} cancelled`,
            },
          });
        }
      }
      // close debts
      await tx.debt.updateMany({
        where: { invoiceId: inv.id, status: { in: ['OPEN', 'PARTIALLY_PAID'] } },
        data: { status: 'WRITTEN_OFF' },
      });
      await tx.invoice.update({
        where: { id: inv.id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
    });

    await this.audit.log({ userId, action: 'CANCEL', entity: 'Invoice', entityId: id, meta: { number: inv.number } });
    return this.get(id);
  }

  /** Add payment (invoice currency) → UZS equivalents applied to debt. */
  async addPayment(id: string, dto: AddInvoicePaymentDto, userId: string) {
    const inv = await this.get(id);
    if (inv.status !== 'CONFIRMED') throw new BadRequestException('Payments are only allowed on confirmed invoices');
    const balance = dec(inv.totalUzs).minus(inv.paidAmountUzs);
    if (balance.lte(0)) throw new BadRequestException('Invoice is already fully paid');
    const amountCur = dec(dto.amount);
    const rate = dec(inv.exchangeRate).gt(0) ? dec(inv.exchangeRate) : dec(1);
    const amountUzs = inv.currency === 'USD' ? round2(amountCur.times(rate)) : amountCur;
    const appliedUzs = Prisma.Decimal.min(amountUzs, balance);
    const appliedCur = inv.currency === 'USD' ? round2(appliedUzs.div(rate)) : appliedUzs;

    const updated = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          invoiceId: inv.id, saleId: inv.saleId, customerId: inv.customerId,
          amount: appliedUzs, method: dto.method, note: dto.note, userId,
        },
      });
      // apply to open debt
      const debts = await tx.debt.findMany({
        where: { invoiceId: inv.id, status: { in: ['OPEN', 'PARTIALLY_PAID'] } },
        orderBy: { createdAt: 'asc' },
      });
      let remaining = appliedUzs;
      for (const d of debts) {
        if (remaining.lte(0)) break;
        const dBalance = d.amount.minus(d.paidAmount);
        const applied = Prisma.Decimal.min(remaining, dBalance);
        const newPaid = d.paidAmount.plus(applied);
        await tx.debt.update({
          where: { id: d.id },
          data: {
            paidAmount: newPaid,
            status: newPaid.gte(d.amount) ? 'PAID' : 'PARTIALLY_PAID',
          },
        });
        await tx.payment.update({ where: { id: payment.id }, data: { debtId: d.id } }).catch(() => {});
        remaining = remaining.minus(applied);
      }
      // update sale paid/debt
      if (inv.saleId) {
        const sale = await tx.sale.findUnique({ where: { id: inv.saleId } });
        if (sale) {
          const newPaid = sale.paidAmount.plus(appliedUzs);
          const newDebt = Prisma.Decimal.max(sale.total.minus(newPaid), ZERO);
          await tx.sale.update({
            where: { id: inv.saleId },
            data: { paidAmount: newPaid, debtAmount: newDebt },
          });
        }
      }
      const newPaidCur = dec(inv.paidAmount).plus(appliedCur);
      const newPaidUzs = dec(inv.paidAmountUzs).plus(appliedUzs);
      const remainingCur = dec(inv.totalUzs).minus(newPaidUzs);
      const paymentStatus = remainingCur.lte(0)
        ? 'PAID'
        : newPaidUzs.gt(0) ? 'PARTIALLY_PAID' : 'UNPAID';
      const curRemaining = inv.currency === 'USD' ? round2(remainingCur.div(rate)) : remainingCur;
      return tx.invoice.update({
        where: { id: inv.id },
        data: {
          paidAmount: newPaidCur,
          paidAmountUzs: newPaidUzs,
          debtAmount: Prisma.Decimal.max(curRemaining, ZERO),
          paymentStatus,
        },
        include: invoiceInclude,
      });
    });

    await this.audit.log({ userId, action: 'PAYMENT', entity: 'Invoice', entityId: id, meta: { amount: dto.amount, method: dto.method } });
    return updated;
  }
}
