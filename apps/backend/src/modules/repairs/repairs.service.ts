import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RepairStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { TelegramService } from '../telegram/telegram.service';
import { paginateArgs } from '../../common/dto/pagination.dto';
import {
  AddPartDto,
  AddServiceDto,
  CreateRepairOrderDto,
  RepairPaymentDto,
  RepairQueryDto,
  StatusDto,
  UpdateRepairOrderDto,
} from './dto';
import { dec, round2, sum, ZERO } from '../../common/utils/money';

const STATUS_FLOW: Record<RepairStatus, RepairStatus[]> = {
  PENDING: ['DIAGNOSTICS', 'CANCELLED'],
  DIAGNOSTICS: ['IN_PROGRESS', 'WAITING_FOR_PARTS', 'CANCELLED'],
  IN_PROGRESS: ['WAITING_FOR_PARTS', 'COMPLETED', 'CANCELLED'],
  WAITING_FOR_PARTS: ['IN_PROGRESS', 'CANCELLED'],
  COMPLETED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

@Injectable()
export class RepairsService {
  constructor(
    private prisma: PrismaService,
    private inventory: InventoryService,
    private audit: AuditService,
    private settings: SettingsService,
    private telegram: TelegramService,
  ) {}

  private async recalcTotals(tx: Prisma.TransactionClient | PrismaService, orderId: string) {
    const order = await tx.repairOrder.findUnique({
      where: { id: orderId },
      include: { services: true, parts: true },
    });
    if (!order) return;
    const laborCost = round2(sum(order.services.map((s) => dec(s.price).times(s.qty))));
    const partsCost = round2(sum(order.parts.map((p) => dec(p.total))));
    const totalCost = round2(laborCost.plus(partsCost).minus(order.discount));
    await tx.repairOrder.update({
      where: { id: orderId },
      data: { laborCost, partsCost, totalCost },
    });
    return { laborCost, partsCost, totalCost };
  }

  async create(dto: CreateRepairOrderDto, userId: string, ip?: string) {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id: dto.vehicleId } });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    if (vehicle.customerId !== dto.customerId) {
      throw new BadRequestException('Vehicle does not belong to this customer');
    }

    const count = await this.prisma.repairOrder.count();
    const number = `R-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(count + 1).padStart(5, '0')}`;

    const order = await this.prisma.$transaction(async (tx) => {
      const created = await tx.repairOrder.create({
        data: {
          number,
          customerId: dto.customerId,
          vehicleId: dto.vehicleId,
          description: dto.description,
          mechanicId: dto.mechanicId || null,
          createdById: userId,
          expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
          internalNotes: dto.internalNotes,
          customerNotes: dto.customerNotes,
          discount: dto.discount ? dec(dto.discount) : ZERO,
        },
      });

      if (dto.services?.length) {
        for (const s of dto.services) {
          await tx.repairService.create({
            data: {
              orderId: created.id,
              name: s.name,
              price: dec(s.price),
              qty: s.qty ?? 1,
            },
          });
        }
      }

      if (dto.parts?.length) {
        for (const p of dto.parts) {
          await this.addPartInternal(tx, created.id, p.productId, p.qty, p.unitPrice, userId);
        }
      }

      await this.recalcTotals(tx, created.id);
      return tx.repairOrder.findUnique({ where: { id: created.id } });
    });

    await this.audit.log({
      userId, action: 'CREATE', entity: 'RepairOrder', entityId: order!.id,
      meta: { number }, ip,
    });
    await this.telegram.notifyNewOrder(order!);
    await this.createNotification('NEW_ORDER', `New repair order ${number}`, order!.description);
    return this.get(order!.id);
  }

  async get(id: string) {
    const order = await this.prisma.repairOrder.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
        vehicle: true,
        mechanic: { select: { id: true, firstName: true, lastName: true } },
        createdBy: { select: { firstName: true, lastName: true } },
        services: true,
        parts: { include: { product: { select: { id: true, sku: true, name: true, barcode: true } } } },
        payments: { orderBy: { createdAt: 'desc' } },
        debts: true,
      },
    });
    if (!order) throw new NotFoundException('Repair order not found');
    return order;
  }

  async list(query: RepairQueryDto) {
    const { skip, take, page, limit } = paginateArgs(query);
    const where: Prisma.RepairOrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.mechanicId ? { mechanicId: query.mechanicId } : {}),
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
              { description: { contains: query.search, mode: 'insensitive' } },
              { customer: { firstName: { contains: query.search, mode: 'insensitive' } } },
              { customer: { lastName: { contains: query.search, mode: 'insensitive' } } },
              { customer: { phone: { contains: query.search } } },
              { vehicle: { plateNumber: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.repairOrder.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { firstName: true, lastName: true, phone: true } },
          vehicle: { select: { brand: true, model: true, plateNumber: true } },
          mechanic: { select: { firstName: true, lastName: true } },
          _count: { select: { services: true, parts: true } },
        },
      }),
      this.prisma.repairOrder.count({ where }),
    ]);
    return { items, total, page, limit, pages: Math.ceil(total / limit) };
  }

  async update(id: string, dto: UpdateRepairOrderDto, userId: string) {
    const order = await this.prisma.repairOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Repair order not found');
    if (['COMPLETED', 'DELIVERED', 'CANCELLED'].includes(order.status)) {
      throw new BadRequestException('Cannot edit a finished order');
    }
    const updated = await this.prisma.repairOrder.update({
      where: { id },
      data: {
        description: dto.description,
        mechanicId: dto.mechanicId,
        expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : undefined,
        internalNotes: dto.internalNotes,
        customerNotes: dto.customerNotes,
        discount: dto.discount !== undefined ? dec(dto.discount) : undefined,
      },
    });
    await this.recalcTotals(this.prisma, id);
    await this.audit.log({ userId, action: 'UPDATE', entity: 'RepairOrder', entityId: id });
    return this.get(id);
  }

  async changeStatus(id: string, dto: StatusDto, userId: string) {
    const order = await this.prisma.repairOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Repair order not found');
    const allowed = STATUS_FLOW[order.status];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(`Cannot move from ${order.status} to ${dto.status}`);
    }

    const now = new Date();
    const data: Prisma.RepairOrderUpdateInput = { status: dto.status };
    if (dto.status === 'IN_PROGRESS' && !order.startedAt) data.startedAt = now;
    if (dto.status === 'COMPLETED') data.completedAt = now;
    if (dto.status === 'DELIVERED') {
      data.deliveredAt = now;
      // Auto-create debt for unpaid balance on delivery
      const balance = dec(order.totalCost).minus(order.paidAmount);
      if (balance.gt(0)) {
        const existing = await this.prisma.debt.findFirst({
          where: { repairOrderId: id, status: { not: 'PAID' } },
        });
        if (!existing) {
          await this.prisma.debt.create({
            data: {
              customerId: order.customerId,
              repairOrderId: id,
              description: `Repair ${order.number} balance`,
              amount: balance,
              status: order.paidAmount.gt(0) ? 'PARTIALLY_PAID' : 'OPEN',
            },
          });
        }
      }
    }
    if (dto.status === 'CANCELLED') {
      // Restore parts stock
      await this.prisma.$transaction(async (tx) => {
        const parts = await tx.repairPart.findMany({ where: { orderId: id } });
        for (const p of parts) {
          await this.inventory.incrementStock(
            tx, p.productId, p.qty,
            { type: 'RETURN', id, note: `Order ${order.number} cancelled` }, userId,
          );
        }
        await tx.repairPart.deleteMany({ where: { orderId: id } });
        await this.recalcTotals(tx, id);
      });
    }

    const updated = await this.prisma.repairOrder.update({ where: { id }, data });
    await this.audit.log({
      userId, action: 'STATUS_CHANGE', entity: 'RepairOrder', entityId: id,
      meta: { from: order.status, to: dto.status },
    });

    if (dto.status === 'COMPLETED') {
      await this.telegram.notifyCompleted(order);
      await this.createNotification('ORDER_COMPLETED', `Order ${order.number} completed`, order.description);
    }
    return this.get(id);
  }

  // ── Services & parts ─────────────────────────────────────

  async addService(id: string, dto: AddServiceDto, userId: string) {
    const order = await this.mustBeOpen(id);
    await this.prisma.repairService.create({
      data: { orderId: id, name: dto.name, price: dec(dto.price), qty: dto.qty ?? 1 },
    });
    await this.recalcTotals(this.prisma, id);
    await this.audit.log({ userId, action: 'ADD_SERVICE', entity: 'RepairOrder', entityId: id });
    return this.get(id);
  }

  async removeService(orderId: string, serviceId: string, userId: string) {
    await this.mustBeOpen(orderId);
    await this.prisma.repairService.delete({ where: { id: serviceId } });
    await this.recalcTotals(this.prisma, orderId);
    await this.audit.log({ userId, action: 'REMOVE_SERVICE', entity: 'RepairOrder', entityId: orderId });
    return this.get(orderId);
  }

  private async addPartInternal(
    tx: Prisma.TransactionClient,
    orderId: string,
    productId: string,
    qty: number,
    unitPrice?: string,
    userId?: string,
  ) {
    const product = await tx.product.findUnique({ where: { id: productId } });
    if (!product || product.isArchived) throw new BadRequestException('Product not found or archived');
    const price = unitPrice ? dec(unitPrice) : product.salePrice;
    const ok = await this.inventory.decrementStock(
      tx, productId, qty,
      { type: 'REPAIR', id: orderId }, userId,
    );
    if (!ok) {
      throw new BadRequestException(`Insufficient stock for ${product.name} (available: ${product.stockQty})`);
    }
    const total = round2(price.times(qty));
    return tx.repairPart.create({
      data: { orderId, productId, qty, unitPrice: price, total },
    });
  }

  async addPart(id: string, dto: AddPartDto, userId: string) {
    await this.mustBeOpen(id);
    await this.prisma.$transaction(async (tx) => {
      await this.addPartInternal(tx, id, dto.productId, dto.qty, dto.unitPrice, userId);
      await this.recalcTotals(tx, id);
    });
    await this.audit.log({ userId, action: 'ADD_PART', entity: 'RepairOrder', entityId: id });
    return this.get(id);
  }

  async removePart(orderId: string, partId: string, userId: string) {
    await this.mustBeOpen(orderId);
    const part = await this.prisma.repairPart.findUnique({ where: { id: partId } });
    if (!part) throw new NotFoundException('Part not found');
    await this.prisma.$transaction(async (tx) => {
      await this.inventory.incrementStock(
        tx, part.productId, part.qty,
        { type: 'RETURN', id: orderId, note: 'Part removed from order' }, userId,
      );
      await tx.repairPart.delete({ where: { id: partId } });
      await this.recalcTotals(tx, orderId);
    });
    await this.audit.log({ userId, action: 'REMOVE_PART', entity: 'RepairOrder', entityId: orderId });
    return this.get(orderId);
  }

  async addPayment(id: string, dto: RepairPaymentDto, userId: string) {
    const order = await this.prisma.repairOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Repair order not found');
    const amount = dec(dto.amount);
    if (amount.lte(0)) throw new BadRequestException('Amount must be positive');

    await this.prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          repairOrderId: id,
          customerId: order.customerId,
          amount,
          method: dto.method,
          note: dto.note,
          userId,
        },
      });
      const newPaid = dec(order.paidAmount).plus(amount);
      await tx.repairOrder.update({ where: { id }, data: { paidAmount: newPaid } });
      // Apply payment to open debt for this order if any
      const debt = await tx.debt.findFirst({
        where: { repairOrderId: id, status: { in: ['OPEN', 'PARTIALLY_PAID'] } },
        orderBy: { createdAt: 'asc' },
      });
      if (debt) {
        const applied = Prisma.Decimal.min(amount, debt.amount.minus(debt.paidAmount));
        const newPaidDebt = dec(debt.paidAmount).plus(applied);
        await tx.debt.update({
          where: { id: debt.id },
          data: {
            paidAmount: newPaidDebt,
            status: newPaidDebt.gte(debt.amount) ? 'PAID' : 'PARTIALLY_PAID',
          },
        });
        await tx.payment.updateMany({
          where: { repairOrderId: id, debtId: null },
          data: { debtId: debt.id },
        });
      }
    });
    await this.audit.log({
      userId, action: 'PAYMENT', entity: 'RepairOrder', entityId: id,
      meta: { amount: amount.toString(), method: dto.method },
    });
    return this.get(id);
  }

  private async mustBeOpen(id: string) {
    const order = await this.prisma.repairOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Repair order not found');
    if (['COMPLETED', 'DELIVERED', 'CANCELLED'].includes(order.status)) {
      throw new BadRequestException('Order is already finished');
    }
    return order;
  }

  private async createNotification(type: string, title: string, message: string) {
    await this.prisma.notification.create({ data: { type, title, message } });
  }
}
