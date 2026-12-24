import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { paginateArgs } from '../../common/dto/pagination.dto';
import { CreateExpenseDto, DebtQueryDto, ExpenseQueryDto, PayDebtDto, ReportQueryDto } from './dto';
import { dec, round2, sum, ZERO } from '../../common/utils/money';

@Injectable()
export class FinanceService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  // ── Expense categories ───────────────────────────────────

  listCategories() {
    return this.prisma.expenseCategory.findMany({
      include: { _count: { select: { expenses: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(name: string, userId?: string) {
    const cat = await this.prisma.expenseCategory.upsert({
      where: { name },
      update: {},
      create: { name },
    });
    await this.audit.log({ userId, action: 'CREATE', entity: 'ExpenseCategory', entityId: cat.id });
    return cat;
  }

  // ── Expenses ─────────────────────────────────────────────

  async listExpenses(query: ExpenseQueryDto) {
    const { skip, take, page, limit } = paginateArgs(query);
    const where: Prisma.ExpenseWhereInput = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.from || query.to
        ? {
            expenseDate: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to + 'T23:59:59') } : {}),
            },
          }
        : {}),
      ...(query.search
        ? { description: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };
    const [items, total, agg] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        skip,
        take,
        orderBy: { expenseDate: 'desc' },
        include: {
          category: { select: { id: true, name: true } },
          user: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.expense.count({ where }),
      this.prisma.expense.aggregate({ where, _sum: { amount: true } }),
    ]);
    return {
      items, total, page, limit, pages: Math.ceil(total / limit),
      totalAmount: agg._sum.amount ?? ZERO,
    };
  }

  async createExpense(dto: CreateExpenseDto, userId?: string) {
    const expense = await this.prisma.expense.create({
      data: {
        categoryId: dto.categoryId || null,
        type: dto.type,
        amount: dec(dto.amount),
        description: dto.description,
        expenseDate: dto.expenseDate ? new Date(dto.expenseDate) : new Date(),
        userId,
      },
      include: { category: true },
    });
    await this.audit.log({
      userId, action: 'CREATE', entity: 'Expense', entityId: expense.id,
      meta: { amount: dto.amount, type: dto.type },
    });
    return expense;
  }

  async removeExpense(id: string, userId?: string) {
    await this.prisma.expense.delete({ where: { id } });
    await this.audit.log({ userId, action: 'DELETE', entity: 'Expense', entityId: id });
    return { success: true };
  }

  // ── Debts ────────────────────────────────────────────────

  async listDebts(query: DebtQueryDto) {
    const { skip, take, page, limit } = paginateArgs(query);
    const where: Prisma.DebtWhereInput = {
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.status ? { status: query.status as any } : {}),
    };
    const [items, total, agg] = await Promise.all([
      this.prisma.debt.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
          sale: { select: { number: true } },
          repairOrder: { select: { number: true } },
        },
      }),
      this.prisma.debt.count({ where }),
      this.prisma.debt.aggregate({
        where: { status: { in: ['OPEN', 'PARTIALLY_PAID'] } },
        _sum: { amount: true, paidAmount: true },
      }),
    ]);
    const outstanding = (agg._sum.amount ?? ZERO).minus(agg._sum.paidAmount ?? ZERO);
    return { items, total, page, limit, pages: Math.ceil(total / limit), outstanding };
  }

  async payDebt(id: string, dto: PayDebtDto, userId?: string) {
    const debt = await this.prisma.debt.findUnique({ where: { id } });
    if (!debt) throw new NotFoundException('Debt not found');
    if (debt.status === 'PAID' || debt.status === 'WRITTEN_OFF') {
      throw new BadRequestException('Debt is already settled');
    }
    const amount = dec(dto.amount);
    const balance = dec(debt.amount).minus(debt.paidAmount);
    if (amount.lte(0) || amount.gt(balance)) {
      throw new BadRequestException(`Amount must be between 0 and ${balance.toFixed(2)}`);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const newPaid = dec(debt.paidAmount).plus(amount);
      const updated = await tx.debt.update({
        where: { id },
        data: {
          paidAmount: newPaid,
          status: newPaid.gte(debt.amount) ? 'PAID' : 'PARTIALLY_PAID',
        },
      });
      await tx.payment.create({
        data: {
          debtId: id,
          customerId: debt.customerId,
          saleId: debt.saleId,
          repairOrderId: debt.repairOrderId,
          amount,
          method: dto.method,
          note: dto.note ?? `Debt payment ${debt.description}`,
          userId,
        },
      });
      return updated;
    });
    await this.audit.log({
      userId, action: 'DEBT_PAYMENT', entity: 'Debt', entityId: id,
      meta: { amount: amount.toString() },
    });
    return result;
  }

  async writeOffDebt(id: string, userId?: string) {
    const debt = await this.prisma.debt.update({
      where: { id },
      data: { status: 'WRITTEN_OFF' },
    });
    await this.audit.log({ userId, action: 'DEBT_WRITEOFF', entity: 'Debt', entityId: id });
    return debt;
  }

  // ── Financial reports ────────────────────────────────────

  private dateRange(query: ReportQueryDto) {
    const now = new Date();
    const from = query.from ? new Date(query.from) : new Date(now.getFullYear(), now.getMonth(), 1);
    const to = query.to ? new Date(query.to + 'T23:59:59') : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    return { from, to };
  }

  async financialReport(query: ReportQueryDto) {
    const { from, to } = this.dateRange(query);
    const range = { gte: from, lte: to };

    const [salesAgg, expensesByType, expensesTotal, paymentsByMethod, repairAgg, cogs] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { createdAt: range, status: { not: 'REFUNDED' } },
        _sum: { total: true, paidAmount: true, debtAmount: true },
        _count: true,
      }),
      this.prisma.expense.groupBy({
        by: ['type'],
        where: { expenseDate: range },
        _sum: { amount: true },
      }),
      this.prisma.expense.aggregate({ where: { expenseDate: range }, _sum: { amount: true } }),
      this.prisma.payment.groupBy({
        by: ['method'],
        where: { createdAt: range, amount: { gt: 0 } },
        _sum: { amount: true },
      }),
      this.prisma.repairOrder.aggregate({
        where: { createdAt: range, status: { not: 'CANCELLED' } },
        _sum: { totalCost: true, paidAmount: true },
        _count: true,
      }),
      // Cost of goods sold ≈ qty sold × purchasePrice (approximation for gross profit)
      this.prisma.$queryRaw<{ cogs: string }[]>`
        SELECT COALESCE(SUM(si.qty::numeric * p."purchasePrice"), 0) AS cogs
        FROM "SaleItem" si
        JOIN "Sale" s ON s.id = si."saleId"
        LEFT JOIN "Product" p ON p.id = si."productId"
        WHERE s."createdAt" >= ${from} AND s."createdAt" <= ${to}
          AND s.status <> 'REFUNDED'
      `,
    ]);

    const revenue = salesAgg._sum.total ?? ZERO;
    const repairRevenue = repairAgg._sum.totalCost ?? ZERO;
    const totalRevenue = revenue.plus(repairRevenue);
    const cogsValue = new Prisma.Decimal(cogs[0]?.cogs ?? 0);
    const grossProfit = totalRevenue.minus(cogsValue);
    const expensesTotalValue = expensesTotal._sum.amount ?? ZERO;
    const netProfit = grossProfit.minus(expensesTotalValue);

    return {
      period: { from, to },
      sales: {
        count: salesAgg._count,
        revenue,
        paid: salesAgg._sum.paidAmount ?? ZERO,
        newDebt: salesAgg._sum.debtAmount ?? ZERO,
      },
      repairs: {
        count: repairAgg._count,
        revenue: repairRevenue,
        collected: repairAgg._sum.paidAmount ?? ZERO,
      },
      totalRevenue,
      cogs: cogsValue,
      grossProfit,
      expenses: {
        total: expensesTotalValue,
        byType: expensesByType.map((e) => ({ type: e.type, amount: e._sum.amount ?? ZERO })),
      },
      netProfit,
      paymentsByMethod: paymentsByMethod.map((p) => ({ method: p.method, total: p._sum.amount ?? ZERO })),
    };
  }

  /** Time-series for charts. */
  async timeSeries(query: ReportQueryDto) {
    const { from, to } = this.dateRange(query);
    const groupBy = query.groupBy ?? 'day';

    const salesRaw = await this.prisma.$queryRaw<any[]>`
      SELECT date_trunc(${groupBy}, "createdAt") AS period,
             SUM(total) AS revenue, COUNT(*)::int AS count
      FROM "Sale"
      WHERE "createdAt" >= ${from} AND "createdAt" <= ${to} AND status <> 'REFUNDED'
      GROUP BY 1 ORDER BY 1
    `;
    const expensesRaw = await this.prisma.$queryRaw<any[]>`
      SELECT date_trunc(${groupBy}, "expenseDate") AS period,
             SUM(amount) AS expenses
      FROM "Expense"
      WHERE "expenseDate" >= ${from} AND "expenseDate" <= ${to}
      GROUP BY 1 ORDER BY 1
    `;
    const repairsRaw = await this.prisma.$queryRaw<any[]>`
      SELECT date_trunc(${groupBy}, "createdAt") AS period,
             SUM("totalCost") AS revenue, COUNT(*)::int AS count
      FROM "RepairOrder"
      WHERE "createdAt" >= ${from} AND "createdAt" <= ${to} AND status <> 'CANCELLED'
      GROUP BY 1 ORDER BY 1
    `;

    const map = new Map<string, any>();
    const key = (d: any) => new Date(d.period).toISOString();
    for (const r of salesRaw) map.set(key(r), { period: key(r), sales: Number(r.revenue), salesCount: r.count, expenses: 0, repairs: 0 });
    for (const r of expensesRaw) {
      const k = key(r);
      if (!map.has(k)) map.set(k, { period: k, sales: 0, salesCount: 0, expenses: Number(r.expenses), repairs: 0 });
      else map.get(k).expenses = Number(r.expenses);
    }
    for (const r of repairsRaw) {
      const k = key(r);
      if (!map.has(k)) map.set(k, { period: k, sales: 0, salesCount: 0, expenses: 0, repairs: Number(r.revenue) });
      else map.get(k).repairs = Number(r.revenue);
    }
    return [...map.values()].sort((a, b) => a.period.localeCompare(b.period));
  }

  async cashFlow(query: ReportQueryDto) {
    const { from, to } = this.dateRange(query);
    const range = { gte: from, lte: to };

    const [inPayments, outPayments, expenses] = await Promise.all([
      this.prisma.payment.aggregate({
        where: { createdAt: range, amount: { gt: 0 } },
        _sum: { amount: true },
      }),
      this.prisma.payment.aggregate({
        where: { createdAt: range, amount: { lt: 0 } },
        _sum: { amount: true },
      }),
      this.prisma.expense.aggregate({ where: { expenseDate: range }, _sum: { amount: true } }),
    ]);

    const moneyIn = inPayments._sum.amount ?? ZERO;
    const refunds = (outPayments._sum.amount ?? ZERO).abs();
    const moneyOut = (expenses._sum.amount ?? ZERO).plus(refunds);
    return {
      period: { from, to },
      moneyIn,
      refunds,
      moneyOut,
      netCashFlow: moneyIn.minus(moneyOut),
    };
  }
}
