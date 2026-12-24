import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { Bot } from 'grammy';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { sum, ZERO, dec } from '../../common/utils/money';

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private bot?: Bot;

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
    private settings: SettingsService,
  ) {}

  async onModuleInit() {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    const enabled = this.config.get<string>('TELEGRAM_ENABLED') === 'true';
    if (!token || !enabled) {
      this.logger.log('Telegram bot disabled (set TELEGRAM_ENABLED=true and TELEGRAM_BOT_TOKEN)');
      return;
    }
    this.bot = new Bot(token);
    this.registerCommands();
    this.bot.catch((err) => this.logger.error('Telegram bot error', err));
    // Long polling — no public webhook needed
    this.bot.start({
      onStart: (info) => this.logger.log(`Telegram bot @${info.username} started`),
    });
  }

  async onModuleDestroy() {
    await this.bot?.stop();
  }

  private async allowedChatIds(): Promise<Set<string>> {
    const fromSettings = await this.settings.getJson<string[]>('telegram_allowed_chat_ids', []);
    const fromEnv = (process.env.TELEGRAM_ALLOWED_CHAT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
    return new Set([...fromSettings, ...fromEnv]);
  }

  private registerCommands() {
    const bot = this.bot!;
    const guard = async (ctx: any, fn: () => Promise<string>) => {
      const chatId = String(ctx.chat?.id ?? '');
      const allowed = await this.allowedChatIds();
      if (allowed.size > 0 && !allowed.has(chatId)) {
        await ctx.reply('⛔ Unauthorized. Your chat ID is not allowed.');
        return;
      }
      try {
        await ctx.reply(await fn());
      } catch (e: any) {
        this.logger.error(`Command failed: ${e.message}`);
        await ctx.reply(`Error: ${e.message}`);
      }
    };

    bot.command('start', (ctx) =>
      guard(ctx, async () =>
        `Auto Service Bot\nCommands: /today /sales /profit /expenses /stock /orders /debts /report\nYour chat ID: ${ctx.chat?.id}`,
      ),
    );
    bot.command('today', (ctx) => guard(ctx, () => this.reportToday()));
    bot.command('sales', (ctx) => guard(ctx, () => this.reportSales(7)));
    bot.command('profit', (ctx) => guard(ctx, () => this.reportProfit(30)));
    bot.command('expenses', (ctx) => guard(ctx, () => this.reportExpenses(30)));
    bot.command('stock', (ctx) => guard(ctx, () => this.reportStock()));
    bot.command('orders', (ctx) => guard(ctx, () => this.reportOrders()));
    bot.command('debts', (ctx) => guard(ctx, () => this.reportDebts()));
    bot.command('report', (ctx) => guard(ctx, () => this.reportMonthly()));
  }

  // ── Report builders ──────────────────────────────────────

  private async reportToday(): Promise<string> {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(); end.setHours(23, 59, 59, 999);
    const [sales, expenses, orders] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { createdAt: { gte: start, lte: end }, status: { not: 'REFUNDED' } },
        _sum: { total: true, paidAmount: true, debtAmount: true },
        _count: true,
      }),
      this.prisma.expense.aggregate({
        where: { expenseDate: { gte: start, lte: end } },
        _sum: { amount: true },
      }),
      this.prisma.repairOrder.count({ where: { createdAt: { gte: start, lte: end } } }),
    ]);
    const revenue = sales._sum.total ?? ZERO;
    const exp = expenses._sum.amount ?? ZERO;
    return [
      '📊 *Bugungi hisobot*',
      `Sotuvlar: ${sales._count} ta — ${revenue.toFixed(0)} UZS`,
      `Qabul qilingan: ${sales._sum.paidAmount?.toFixed(0) ?? 0} UZS`,
      `Yangi qarz: ${sales._sum.debtAmount?.toFixed(0) ?? 0} UZS`,
      `Xarajatlar: ${exp.toFixed(0)} UZS`,
      `Yangi buyurtmalar: ${orders}`,
    ].join('\n');
  }

  private async reportSales(days: number): Promise<string> {
    const since = new Date(Date.now() - days * 86400_000);
    const agg = await this.prisma.sale.aggregate({
      where: { createdAt: { gte: since }, status: { not: 'REFUNDED' } },
      _sum: { total: true },
      _count: true,
    });
    return `💰 So'nggi ${days} kunlik sotuvlar: ${agg._count} ta, ${(agg._sum.total ?? ZERO).toFixed(0)} UZS`;
  }

  private async reportProfit(days: number): Promise<string> {
    const since = new Date(Date.now() - days * 86400_000);
    const [sales, expenses] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { createdAt: { gte: since }, status: { not: 'REFUNDED' } },
        _sum: { total: true },
      }),
      this.prisma.expense.aggregate({
        where: { expenseDate: { gte: since } },
        _sum: { amount: true },
      }),
    ]);
    const revenue = sales._sum.total ?? ZERO;
    const exp = expenses._sum.amount ?? ZERO;
    const profit = revenue.minus(exp);
    return [
      `📈 So'nggi ${days} kun foyda`,
      `Daromad: ${revenue.toFixed(0)} UZS`,
      `Xarajat: ${exp.toFixed(0)} UZS`,
      `Foyda: *${profit.toFixed(0)} UZS*`,
    ].join('\n');
  }

  private async reportExpenses(days: number): Promise<string> {
    const since = new Date(Date.now() - days * 86400_000);
    const grouped = await this.prisma.expense.groupBy({
      by: ['type'],
      where: { expenseDate: { gte: since } },
      _sum: { amount: true },
    });
    const total = sum(grouped.map((g) => g._sum.amount ?? ZERO));
    const lines = grouped.map((g) => `• ${g.type}: ${(g._sum.amount ?? ZERO).toFixed(0)} UZS`);
    return [`💸 So'nggi ${days} kun xarajatlari: ${total.toFixed(0)} UZS`, ...lines].join('\n');
  }

  private async reportStock(): Promise<string> {
    const low = await this.prisma.$queryRaw<any[]>`
      SELECT name, sku, "stockQty", "minStockQty" FROM "Product"
      WHERE "stockQty" <= "minStockQty" AND "isArchived" = false LIMIT 20
    `;
    if (low.length === 0) return '✅ Omborda kam qolgan tovarlar yo\'q.';
    const lines = low.map((p) => `⚠️ ${p.name} (${p.sku}): ${p.stockQty} dona`);
    return ['📦 Kam zaxira:', ...lines].join('\n');
  }

  private async reportOrders(): Promise<string> {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const byStatus = await this.prisma.repairOrder.groupBy({
      by: ['status'],
      where: { createdAt: { gte: today } },
      _count: true,
    });
    const active = await this.prisma.repairOrder.count({
      where: { status: { in: ['PENDING', 'DIAGNOSTICS', 'IN_PROGRESS', 'WAITING_FOR_PARTS'] } },
    });
    const lines = byStatus.map((s) => `• ${s.status}: ${s._count}`);
    return [`🔧 Bugungi buyurtmalar: ${byStatus.reduce((a, b) => a + b._count, 0)}`, ...lines, `Faol buyurtmalar jami: ${active}`].join('\n');
  }

  private async reportDebts(): Promise<string> {
    const debts = await this.prisma.debt.findMany({
      where: { status: { in: ['OPEN', 'PARTIALLY_PAID'] } },
      include: { customer: { select: { firstName: true, lastName: true, phone: true } } },
    });
    const total = sum(debts.map((d) => dec(d.amount).minus(d.paidAmount)));
    const lines = debts.slice(0, 10).map((d) => {
      const bal = dec(d.amount).minus(d.paidAmount).toFixed(0);
      return `• ${d.customer.firstName} ${d.customer.lastName} (${d.customer.phone}): ${bal} UZS`;
    });
    return [`💳 Ochiq qarzlar jami: ${total.toFixed(0)} UZS (${debts.length} ta)`, ...lines].join('\n');
  }

  private async reportMonthly(): Promise<string> {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const [sales, expenses] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { createdAt: { gte: start }, status: { not: 'REFUNDED' } },
        _sum: { total: true },
        _count: true,
      }),
      this.prisma.expense.aggregate({
        where: { expenseDate: { gte: start } },
        _sum: { amount: true },
      }),
    ]);
    const revenue = sales._sum.total ?? ZERO;
    const exp = expenses._sum.amount ?? ZERO;
    return [
      `📅 *${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')} oylik hisobot*`,
      `Sotuvlar: ${sales._count} ta — ${revenue.toFixed(0)} UZS`,
      `Xarajatlar: ${exp.toFixed(0)} UZS`,
      `Foyda: *${revenue.minus(exp).toFixed(0)} UZS*`,
    ].join('\n');
  }

  // ── Proactive notifications ──────────────────────────────

  async notifyNewOrder(order: any) {
    const text = `🆕 Yangi buyurtma ${order.number}\n${order.description}\nMijoz: ${order.customerId}`;
    await this.broadcast(text);
    await this.prisma.notification.create({
      data: { type: 'NEW_ORDER', title: `New order ${order.number}`, message: order.description },
    });
  }

  async notifyCompleted(order: any) {
    const text = `✅ Buyurtma ${order.number} yakunlandi\nJami: ${dec(order.totalCost).toFixed(0)} UZS`;
    await this.broadcast(text);
  }

  async notifyLowStock(productName: string, sku: string, qty: number) {
    await this.broadcast(`⚠️ Kam zaxira: ${productName} (${sku}) — ${qty} dona`);
  }

  async notifyDebts() {
    const text = await this.reportDebts();
    await this.broadcast(`🔔 Qarz eslatmasi:\n${text}`);
  }

  /** Send a message to all authorized chats. */
  async broadcast(text: string) {
    if (!this.bot) return;
    const allowed = await this.allowedChatIds();
    for (const chatId of allowed) {
      try {
        await this.bot.api.sendMessage(chatId, text, { parse_mode: 'Markdown' });
      } catch (e: any) {
        this.logger.warn(`Failed to send to ${chatId}: ${e.message}`);
      }
    }
  }

  /** Daily financial report cron — 21:00 Asia/Tashkent (16:00 UTC). */
  @Cron('0 16 * * *', { timeZone: 'UTC' })
  async dailyReport() {
    if (!this.bot) return;
    const text = await this.reportToday();
    await this.broadcast(`🌙 Kunlik hisobot:\n${text}`);
  }
}
