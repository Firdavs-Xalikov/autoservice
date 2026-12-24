import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { dec, sum, ZERO } from '../../common/utils/money';

function startOfDay(d: Date) { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function endOfDay(d: Date) { const x = new Date(d); x.setHours(23,59,59,999); return x; }
function startOfWeek(d: Date) { const x = startOfDay(d); x.setDate(x.getDate() - x.getDay()); return x; }
function startOfMonth(d: Date) { return new Date(d.getFullYear(), d.getMonth(), 1); }
function startOfYear(d: Date) { return new Date(d.getFullYear(), 0, 1); }

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private prisma: PrismaService) {}

  @Get('stats')
  @RequirePermissions(PERMISSIONS.DASHBOARD_READ)
  async stats(@Query('from') fromQ?: string, @Query('to') toQ?: string) {
    const now = new Date();
    const customFrom = fromQ ? new Date(fromQ) : null;
    const customTo = toQ ? new Date(toQ + 'T23:59:59') : null;

    const ranges = {
      today: { gte: startOfDay(now), lte: endOfDay(now) },
      week: { gte: startOfWeek(now), lte: endOfDay(now) },
      month: { gte: startOfMonth(now), lte: endOfDay(now) },
      year: { gte: startOfYear(now), lte: endOfDay(now) },
      custom: customFrom && customTo ? { gte: customFrom, lte: customTo } : null,
    };

    const salesFor = async (range: { gte: Date; lte: Date } | null) => {
      if (!range) return { revenue: ZERO, count: 0, paid: ZERO, debt: ZERO };
      const agg = await this.prisma.sale.aggregate({
        where: { createdAt: range, status: { not: 'REFUNDED' } },
        _sum: { total: true, paidAmount: true, debtAmount: true },
        _count: true,
      });
      return {
        revenue: agg._sum.total ?? ZERO,
        count: agg._count,
        paid: agg._sum.paidAmount ?? ZERO,
        debt: agg._sum.debtAmount ?? ZERO,
      };
    };
    const expensesFor = async (range: { gte: Date; lte: Date } | null) => {
      if (!range) return ZERO;
      const agg = await this.prisma.expense.aggregate({
        where: { expenseDate: range },
        _sum: { amount: true },
      });
      return agg._sum.amount ?? ZERO;
    };

    const [today, week, month, year, custom, activeOrders, debts, inventoryValue, repairsMonth] =
      await Promise.all([
        salesFor(ranges.today),
        salesFor(ranges.week),
        salesFor(ranges.month),
        salesFor(ranges.year),
        salesFor(ranges.custom),
        this.prisma.repairOrder.count({
          where: { status: { in: ['PENDING', 'DIAGNOSTICS', 'IN_PROGRESS', 'WAITING_FOR_PARTS'] } },
        }),
        this.prisma.debt.aggregate({
          where: { status: { in: ['OPEN', 'PARTIALLY_PAID'] } },
          _sum: { amount: true, paidAmount: true },
        }),
        this.prisma.$queryRaw<{ value: string }[]>`
          SELECT COALESCE(SUM("stockQty"::numeric * "purchasePrice"), 0) AS value
          FROM "Product" WHERE "isArchived" = false
        `,
        this.prisma.repairOrder.aggregate({
          where: { createdAt: ranges.month, status: { not: 'CANCELLED' } },
          _sum: { totalCost: true, paidAmount: true },
          _count: true,
        }),
      ]);

    const expensesMonth = await expensesFor(ranges.month);
    const expensesToday = await expensesFor(ranges.today);
    const expensesYear = await expensesFor(ranges.year);
    const expensesCustom = await expensesFor(ranges.custom);

    const outstandingDebt = (debts._sum.amount ?? ZERO).minus(debts._sum.paidAmount ?? ZERO);
    const repairRevenueMonth = repairsMonth._sum.totalCost ?? ZERO;

    return {
      periods: {
        today: { ...today, expenses: expensesToday, profit: today.revenue.plus(repairRevenueMonth).minus(expensesToday) },
        week: { ...week },
        month: {
          ...month,
          expenses: expensesMonth,
          repairRevenue: repairRevenueMonth,
          repairCount: repairsMonth._count,
          profit: month.revenue.plus(repairRevenueMonth).minus(expensesMonth),
        },
        year: { ...year, expenses: expensesYear },
        ...(ranges.custom && customFrom && customTo
          ? { custom: { ...custom, expenses: expensesCustom, from: customFrom, to: customTo } }
          : {}),
      },
      activeRepairOrders: activeOrders,
      outstandingDebt,
      openDebtsCount: await this.prisma.debt.count({ where: { status: { in: ['OPEN', 'PARTIALLY_PAID'] } } }),
      inventoryValue: new Prisma.Decimal(inventoryValue[0]?.value ?? 0),
      lowStockCount: await this.prisma.$queryRaw<{ c: bigint }[]>`
        SELECT COUNT(*)::bigint AS c FROM "Product"
        WHERE "stockQty" <= "minStockQty" AND "isArchived" = false
      `.then((r) => Number(r[0]?.c ?? 0)),
    };
  }

  @Get('best-sellers')
  @RequirePermissions(PERMISSIONS.DASHBOARD_READ)
  async bestSellers(@Query('limit') limitQ?: string, @Query('from') fromQ?: string, @Query('to') toQ?: string) {
    const limit = Math.min(parseInt(limitQ || '10', 10), 50);
    const from = fromQ ? new Date(fromQ) : new Date(Date.now() - 30 * 86400_000);
    const to = toQ ? new Date(toQ + 'T23:59:59') : new Date();
    return this.prisma.$queryRaw<any[]>`
      SELECT si."productId", p.sku, p.name,
             SUM(si.qty)::int AS qty,
             SUM(si.total) AS revenue
      FROM "SaleItem" si
      JOIN "Sale" s ON s.id = si."saleId"
      JOIN "Product" p ON p.id = si."productId"
      WHERE s."createdAt" >= ${from} AND s."createdAt" <= ${to}
        AND s.status <> 'REFUNDED' AND si."productId" IS NOT NULL
      GROUP BY si."productId", p.sku, p.name
      ORDER BY qty DESC
      LIMIT ${limit}
    `;
  }

  @Get('employee-performance')
  @RequirePermissions(PERMISSIONS.DASHBOARD_READ)
  async employeePerformance(@Query('from') fromQ?: string, @Query('to') toQ?: string) {
    const from = fromQ ? new Date(fromQ) : startOfMonth(new Date());
    const to = toQ ? new Date(toQ + 'T23:59:59') : endOfDay(new Date());
    const range = { gte: from, lte: to };

    const [salesByUser, repairsByUser, paymentsByUser] = await Promise.all([
      this.prisma.sale.groupBy({
        by: ['userId'],
        where: { createdAt: range, status: { not: 'REFUNDED' } },
        _sum: { total: true },
        _count: true,
      }),
      this.prisma.repairOrder.groupBy({
        by: ['mechanicId'],
        where: { createdAt: range, status: { not: 'CANCELLED' } },
        _sum: { totalCost: true },
        _count: true,
      }),
      this.prisma.payment.groupBy({
        by: ['userId'],
        where: { createdAt: range, amount: { gt: 0 }, userId: { not: null } },
        _sum: { amount: true },
        _count: true,
      }),
    ]);

    const userIds = new Set<string>();
    salesByUser.forEach((s) => userIds.add(s.userId));
    repairsByUser.forEach((r) => r.mechanicId && userIds.add(r.mechanicId));
    paymentsByUser.forEach((p) => p.userId && userIds.add(p.userId));

    const users = await this.prisma.user.findMany({
      where: { id: { in: [...userIds] } },
      select: { id: true, firstName: true, lastName: true, role: { select: { name: true } } },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));

    const rows = [...userIds].map((id) => {
      const u = userMap.get(id);
      const s = salesByUser.find((x) => x.userId === id);
      const r = repairsByUser.find((x) => x.mechanicId === id);
      const p = paymentsByUser.find((x) => x.userId === id);
      return {
        userId: id,
        name: u ? `${u.firstName} ${u.lastName}` : '—',
        role: u?.role.name ?? '—',
        salesCount: s?._count ?? 0,
        salesTotal: s?._sum.total ?? ZERO,
        repairsCount: r?._count ?? 0,
        repairsTotal: r?._sum.totalCost ?? ZERO,
        paymentsTotal: p?._sum.amount ?? ZERO,
      };
    });
    return rows.sort((a, b) => dec(b.salesTotal).plus(b.repairsTotal).cmp(dec(a.salesTotal).plus(a.repairsTotal)));
  }

  @Get('low-stock')
  @RequirePermissions(PERMISSIONS.DASHBOARD_READ)
  lowStock() {
    return this.prisma.$queryRaw<any[]>`
      SELECT p.id, p.sku, p.name, p."stockQty", p."minStockQty", c.name AS "categoryName"
      FROM "Product" p
      LEFT JOIN "Category" c ON c.id = p."categoryId"
      WHERE p."stockQty" <= p."minStockQty" AND p."isArchived" = false
      ORDER BY p."stockQty" ASC
      LIMIT 20
    `;
  }
}
