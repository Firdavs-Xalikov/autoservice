import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateEmployeeDto, CreateSalaryDto, UpdateEmployeeDto } from './dto';

@Injectable()
export class RolesService {
  constructor(private prisma: PrismaService) {}

  listRoles() {
    return this.prisma.role.findMany({ orderBy: { name: 'asc' } });
  }

  async upsertRolePermissions(name: string, permissions: string[]) {
    const role = await this.prisma.role.findUnique({ where: { name: name as any } });
    if (!role) throw new NotFoundException('Role not found');
    return this.prisma.role.update({ where: { id: role.id }, data: { permissions } });
  }

  // ── Employees ────────────────────────────────────────────

  listEmployees(query: { search?: string; status?: string; page?: number; limit?: number }) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const where: Prisma.EmployeeWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { user: { firstName: { contains: query.search, mode: 'insensitive' } } },
              { user: { lastName: { contains: query.search, mode: 'insensitive' } } },
              { user: { email: { contains: query.search, mode: 'insensitive' } } },
              { position: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    return Promise.all([
      this.prisma.employee.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, email: true, firstName: true, lastName: true, phone: true, role: { select: { name: true } } } },
          salaries: { orderBy: { year: 'desc' } },
        },
      }),
      this.prisma.employee.count({ where }),
    ]).then(([items, total]) => ({ items, total, page, limit, pages: Math.ceil(total / limit) }));
  }

  async createEmployee(dto: CreateEmployeeDto) {
    const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException('User not found');
    const existing = await this.prisma.employee.findUnique({ where: { userId: dto.userId } });
    if (existing) throw new BadRequestException('Employee profile already exists for this user');
    return this.prisma.employee.create({
      data: {
        userId: dto.userId,
        position: dto.position,
        hireDate: dto.hireDate ? new Date(dto.hireDate) : undefined,
        salary: dto.salary ? new Prisma.Decimal(dto.salary) : undefined,
      },
      include: { user: { select: { firstName: true, lastName: true, email: true } } },
    });
  }

  async updateEmployee(id: string, dto: UpdateEmployeeDto) {
    const data: Prisma.EmployeeUpdateInput = {};
    if (dto.position !== undefined) data.position = dto.position;
    if (dto.hireDate !== undefined) data.hireDate = dto.hireDate ? new Date(dto.hireDate) : null;
    if (dto.salary !== undefined) data.salary = dto.salary ? new Prisma.Decimal(dto.salary) : null;
    if (dto.status !== undefined) data.status = dto.status;
    const emp = await this.prisma.employee.update({ where: { id }, data });
    return emp;
  }

  async employeeStats(id: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!employee) throw new NotFoundException('Employee not found');

    const [salesCount, repairsAssigned, repairsCompleted, paymentsCount] = await Promise.all([
      this.prisma.sale.count({ where: { userId: employee.userId } }),
      this.prisma.repairOrder.count({ where: { mechanicId: employee.userId } }),
      this.prisma.repairOrder.count({ where: { mechanicId: employee.userId, status: 'DELIVERED' } }),
      this.prisma.payment.count({ where: { userId: employee.userId } }),
    ]);
    const salesAgg = await this.prisma.sale.aggregate({
      where: { userId: employee.userId },
      _sum: { total: true },
    });
    return {
      employee,
      stats: {
        salesCount,
        salesTotal: salesAgg._sum.total ?? 0,
        repairsAssigned,
        repairsCompleted,
        paymentsCount,
      },
    };
  }

  // ── Salaries ─────────────────────────────────────────────

  listSalaries(query: { year?: number; month?: number; employeeId?: string }) {
    const where: Prisma.SalaryWhereInput = {
      ...(query.year ? { year: query.year } : {}),
      ...(query.month ? { month: query.month } : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    };
    return this.prisma.salary.findMany({
      where,
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
      include: { employee: { include: { user: { select: { firstName: true, lastName: true, email: true } } } } },
    });
  }

  async createSalary(dto: CreateSalaryDto, userId?: string) {
    try {
      return await this.prisma.salary.create({
        data: {
          employeeId: dto.employeeId,
          month: dto.month,
          year: dto.year,
          amount: new Prisma.Decimal(dto.amount),
          bonus: dto.bonus ? new Prisma.Decimal(dto.bonus) : new Prisma.Decimal(0),
        },
        include: { employee: { include: { user: { select: { firstName: true, lastName: true } } } } },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new BadRequestException('Salary for this month already exists');
      }
      throw e;
    }
  }

  async paySalary(id: string, userId?: string) {
    const salary = await this.prisma.salary.findUnique({ where: { id } });
    if (!salary) throw new NotFoundException('Salary not found');
    // Record salary payment as an expense for correct bookkeeping
    await this.prisma.$transaction(async (tx) => {
      await tx.salary.update({ where: { id }, data: { status: 'PAID', paidAt: new Date() } });
      await tx.expense.create({
        data: {
          type: 'SALARY',
          amount: salary.amount.plus(salary.bonus),
          description: `Salary ${salary.month}/${salary.year} — employee ${salary.employeeId}`,
          expenseDate: new Date(),
          userId,
        },
      });
    });
    return this.prisma.salary.findUnique({ where: { id } });
  }
}
