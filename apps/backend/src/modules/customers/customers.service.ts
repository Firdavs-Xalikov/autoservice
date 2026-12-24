import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { paginateArgs } from '../../common/dto/pagination.dto';
import {
  CreateCustomerDto,
  CreateVehicleDto,
  CustomerQueryDto,
  UpdateCustomerDto,
  UpdateVehicleDto,
} from './dto';

@Injectable()
export class CustomersService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  async list(query: CustomerQueryDto) {
    const { skip, take, page, limit } = paginateArgs(query);
    const where: Prisma.CustomerWhereInput = {
      isArchived: query.isArchived === 'true' ? true : query.isArchived === 'false' ? false : undefined,
      ...(query.search
        ? {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { vehicles: { select: { id: true, brand: true, model: true, plateNumber: true } } },
      }),
      this.prisma.customer.count({ where }),
    ]);
    return { items, total, page, limit, pages: Math.ceil(total / limit) };
  }

  async get(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        vehicles: true,
        sales: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: { items: true },
        },
        repairOrders: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: { vehicle: true },
        },
        payments: { orderBy: { createdAt: 'desc' }, take: 50 },
        debts: { where: { status: { not: 'PAID' } } },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  async create(dto: CreateCustomerDto, userId?: string) {
    const exists = await this.prisma.customer.findUnique({ where: { phone: dto.phone } });
    if (exists) throw new BadRequestException('Customer with this phone already exists');
    const customer = await this.prisma.customer.create({ data: dto });
    await this.audit.log({ userId, action: 'CREATE', entity: 'Customer', entityId: customer.id });
    return customer;
  }

  async update(id: string, dto: UpdateCustomerDto, userId?: string) {
    const customer = await this.prisma.customer.update({ where: { id }, data: dto });
    await this.audit.log({ userId, action: 'UPDATE', entity: 'Customer', entityId: id });
    return customer;
  }

  async remove(id: string, userId?: string) {
    await this.prisma.customer.update({ where: { id }, data: { isArchived: true } });
    await this.audit.log({ userId, action: 'ARCHIVE', entity: 'Customer', entityId: id });
    return { success: true };
  }

  // ── Vehicles ─────────────────────────────────────────────

  async createVehicle(dto: CreateVehicleDto, userId?: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id: dto.customerId } });
    if (!customer) throw new NotFoundException('Customer not found');
    const exists = await this.prisma.vehicle.findUnique({ where: { plateNumber: dto.plateNumber } });
    if (exists) throw new BadRequestException('Plate number already registered');
    const vehicle = await this.prisma.vehicle.create({ data: dto });
    await this.audit.log({ userId, action: 'CREATE', entity: 'Vehicle', entityId: vehicle.id });
    return vehicle;
  }

  async updateVehicle(id: string, dto: UpdateVehicleDto, userId?: string) {
    const vehicle = await this.prisma.vehicle.update({ where: { id }, data: dto });
    await this.audit.log({ userId, action: 'UPDATE', entity: 'Vehicle', entityId: id });
    return vehicle;
  }

  async removeVehicle(id: string, userId?: string) {
    const orders = await this.prisma.repairOrder.count({ where: { vehicleId: id } });
    if (orders > 0) throw new BadRequestException('Cannot delete vehicle with repair history');
    await this.prisma.vehicle.delete({ where: { id } });
    await this.audit.log({ userId, action: 'DELETE', entity: 'Vehicle', entityId: id });
    return { success: true };
  }

  async search(q: string) {
    if (!q || q.length < 2) return [];
    return this.prisma.customer.findMany({
      where: {
        isArchived: false,
        OR: [
          { firstName: { contains: q, mode: 'insensitive' } },
          { lastName: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q } },
        ],
      },
      take: 20,
      include: { vehicles: { select: { id: true, brand: true, model: true, plateNumber: true } } },
    });
  }
}
