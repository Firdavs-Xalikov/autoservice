import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { FinanceService } from './finance.service';
import { FinanceExportService } from './finance-export.service';
import {
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  DebtQueryDto,
  ExpenseQueryDto,
  PayDebtDto,
  ReportQueryDto,
} from './dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../audit/audit.service';

@ApiTags('finance')
@ApiBearerAuth()
@Controller()
export class FinanceController {
  constructor(
    private finance: FinanceService,
    private exporter: FinanceExportService,
    private audit: AuditService,
  ) {}

  // ── Expense categories ───────────────────────────────────

  @Get('expense-categories')
  @RequirePermissions(PERMISSIONS.FINANCE_READ)
  categories() {
    return this.finance.listCategories();
  }

  @Post('expense-categories')
  @RequirePermissions(PERMISSIONS.FINANCE_WRITE)
  createCategory(@Body() dto: CreateExpenseCategoryDto, @CurrentUser() u: AuthUser) {
    return this.finance.createCategory(dto.name, u.id);
  }

  // ── Expenses ─────────────────────────────────────────────

  @Get('expenses')
  @RequirePermissions(PERMISSIONS.FINANCE_READ)
  expenses(@Query() query: ExpenseQueryDto) {
    return this.finance.listExpenses(query);
  }

  @Post('expenses')
  @RequirePermissions(PERMISSIONS.FINANCE_WRITE)
  createExpense(@Body() dto: CreateExpenseDto, @CurrentUser() u: AuthUser) {
    return this.finance.createExpense(dto, u.id);
  }

  @Delete('expenses/:id')
  @RequirePermissions(PERMISSIONS.FINANCE_WRITE)
  removeExpense(@Param('id') id: string, @CurrentUser() u: AuthUser) {
    return this.finance.removeExpense(id, u.id);
  }

  // ── Debts ────────────────────────────────────────────────

  @Get('debts')
  @RequirePermissions(PERMISSIONS.DEBTS_READ)
  debts(@Query() query: DebtQueryDto) {
    return this.finance.listDebts(query);
  }

  @Post('debts/:id/pay')
  @RequirePermissions(PERMISSIONS.DEBTS_WRITE)
  payDebt(@Param('id') id: string, @Body() dto: PayDebtDto, @CurrentUser() u: AuthUser) {
    return this.finance.payDebt(id, dto, u.id);
  }

  @Post('debts/:id/write-off')
  @RequirePermissions(PERMISSIONS.DEBTS_WRITE)
  writeOff(@Param('id') id: string, @CurrentUser() u: AuthUser) {
    return this.finance.writeOffDebt(id, u.id);
  }

  // ── Reports ──────────────────────────────────────────────

  @Get('reports/financial')
  @RequirePermissions(PERMISSIONS.FINANCE_READ)
  financialReport(@Query() query: ReportQueryDto) {
    return this.finance.financialReport(query);
  }

  @Get('reports/timeseries')
  @RequirePermissions(PERMISSIONS.FINANCE_READ)
  timeSeries(@Query() query: ReportQueryDto) {
    return this.finance.timeSeries(query);
  }

  @Get('reports/cashflow')
  @RequirePermissions(PERMISSIONS.FINANCE_READ)
  cashFlow(@Query() query: ReportQueryDto) {
    return this.finance.cashFlow(query);
  }

  @Get('reports/export.xlsx')
  @RequirePermissions(PERMISSIONS.REPORTS_EXPORT)
  async exportXlsx(@Query() query: ReportQueryDto, @Res() res: Response, @CurrentUser() u: AuthUser) {
    const buffer = await this.exporter.exportExcel(query);
    await this.audit.log({ userId: u.id, action: 'EXPORT', entity: 'Report', meta: { format: 'xlsx' } });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=financial-report.xlsx');
    res.send(buffer);
  }

  @Get('reports/export.pdf')
  @RequirePermissions(PERMISSIONS.REPORTS_EXPORT)
  async exportPdf(@Query() query: ReportQueryDto, @Res() res: Response, @CurrentUser() u: AuthUser) {
    const buffer = await this.exporter.exportPdf(query);
    await this.audit.log({ userId: u.id, action: 'EXPORT', entity: 'Report', meta: { format: 'pdf' } });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename=financial-report.pdf');
    res.send(buffer);
  }
}
