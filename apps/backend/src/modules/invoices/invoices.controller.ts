import {
  Body, Controller, Get, Param, Post, Put, Query, Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import PDFDocument from 'pdfkit';
import * as ExcelJS from 'exceljs';
import { InvoicesService } from './invoices.service';
import { AddInvoicePaymentDto, CreateInvoiceDto, InvoiceQueryDto, UpdateInvoiceDto } from './dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../audit/audit.service';

@ApiTags('invoices')
@ApiBearerAuth()
@Controller('invoices')
export class InvoicesController {
  constructor(
    private invoices: InvoicesService,
    private audit: AuditService,
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.INVOICES_WRITE)
  create(@Body() dto: CreateInvoiceDto, @CurrentUser() user: AuthUser) {
    return this.invoices.create(dto, user.id);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.INVOICES_READ)
  list(@Query() query: InvoiceQueryDto) {
    return this.invoices.list(query);
  }

  @Get('export.xlsx')
  @RequirePermissions(PERMISSIONS.INVOICES_EXPORT)
  async exportExcel(@Query() query: InvoiceQueryDto, @Res() res: Response, @CurrentUser() user: AuthUser) {
    const data = await this.invoices.list({ ...query, limit: 1000 });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Invoices');
    ws.columns = [
      { header: 'Number', key: 'number', width: 18 },
      { header: 'Date', key: 'date', width: 20 },
      { header: 'Customer', key: 'customer', width: 25 },
      { header: 'Phone', key: 'phone', width: 18 },
      { header: 'Currency', key: 'currency', width: 10 },
      { header: 'Total', key: 'total', width: 18 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Payment', key: 'payment', width: 16 },
    ];
    for (const inv of data.items as any[]) {
      ws.addRow({
        number: inv.number,
        date: inv.createdAt,
        customer: inv.customer ? `${inv.customer.firstName} ${inv.customer.lastName}` : inv.customerName,
        phone: inv.customer?.phone ?? inv.customerPhone,
        currency: inv.currency,
        total: Number(inv.currency === 'USD' ? inv.totalUsd : inv.totalUzs),
        status: inv.status,
        payment: inv.paymentStatus,
      });
    }
    await this.audit.log({ userId: user.id, action: 'EXPORT', entity: 'Invoice', meta: { format: 'xlsx' } });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=invoices.xlsx');
    await wb.xlsx.write(res);
    res.end();
  }

  @Get(':id/pdf')
  @RequirePermissions(PERMISSIONS.INVOICES_READ)
  async pdf(@Param('id') id: string, @Res() res: Response, @CurrentUser() user: AuthUser) {
    const inv = await this.invoices.get(id);
    await this.audit.log({ userId: user.id, action: 'EXPORT', entity: 'Invoice', entityId: id, meta: { format: 'pdf' } });

    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${inv.number}.pdf"`);
    doc.pipe(res);

    const fmt = (v: any) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const money = (usd: any, uzs: any) =>
      inv.currency === 'USD' ? `$${fmt(usd)}` : `${fmt(uzs)} UZS`;

    // Header
    doc.fontSize(16).text('EXPENSE INVOICE / RASXOD QOG\u2018OZ / ЧИҚИМ НАКЛАДНАЯ', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(10);
    doc.text(`Invoice №: ${inv.number}`, { continued: true }).text(`   Date: ${inv.createdAt.toISOString().slice(0, 10)}`);
    doc.text(`Warehouse: ${inv.warehouse ?? '—'}   Currency: ${inv.currency}   Rate: ${Number(inv.exchangeRate).toLocaleString()} UZS/USD`);
    doc.moveDown(0.5);

    // Parties
    const custName = inv.customer ? `${inv.customer.firstName} ${inv.customer.lastName}` : inv.customerName;
    const custPhone = inv.customer?.phone ?? inv.customerPhone;
    doc.fontSize(10).text(`Customer: ${custName ?? '—'}   Phone: ${custPhone ?? '—'}`);
    if (inv.contractNumber) doc.text(`Contract №: ${inv.contractNumber}`);
    if (inv.responsible) doc.text(`Responsible: ${inv.responsible.firstName} ${inv.responsible.lastName}`);
    doc.text(`Status: ${inv.status}   Payment: ${inv.paymentStatus}`);
    doc.moveDown(0.5);

    // Table
    const cols = [30, 250, 45, 70, 70, 70];
    let x = 40;
    const row = (cells: string[], bold = false) => {
      if (bold) doc.font('Helvetica-Bold');
      let cx = x;
      cells.forEach((c, i) => { doc.text(c, cx, doc.y, { width: cols[i], continued: false }); cx += cols[i]; });
      doc.y += 2;
      doc.moveTo(x, doc.y).lineTo(x + 520, doc.y).stroke();
      doc.y += 4;
      if (bold) doc.font('Helvetica');
    };
    row(['№', 'Product', 'Qty', 'Price', 'Amount', 'Cur. amount'], true);
    inv.items.forEach((it: any, idx: number) => {
      if (doc.y > 720) { doc.addPage(); row(['№', 'Product', 'Qty', 'Price', 'Amount', 'Cur. amount'], true); }
      const curPrice = inv.currency === 'USD' ? it.priceUsd : it.priceUzs;
      const curTotal = inv.currency === 'USD' ? it.totalUsd : it.totalUzs;
      row([
        String(idx + 1),
        `${it.name}${it.article ? ` (${it.article})` : ''}`,
        String(it.qty),
        fmt(curPrice),
        fmt(it.totalUzs),
        fmt(curTotal),
      ]);
    });
    doc.moveDown(0.5);
    doc.font('Helvetica-Bold');
    doc.text(`Total qty: ${inv.totalQty}   TOTAL: ${fmt(inv.totalUzs)} UZS  /  ${fmt(inv.totalUsd)} USD`, { align: 'right' });
    doc.text(`Paid: ${fmt(inv.paidAmountUzs)} UZS   Debt: ${fmt(inv.debtAmount)} ${inv.currency}`, { align: 'right' });
    doc.font('Helvetica');
    doc.moveDown(2);
    doc.text('Signature: ____________________      Signature: ____________________', { align: 'center' });
    doc.end();
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.INVOICES_READ)
  get(@Param('id') id: string) {
    return this.invoices.get(id);
  }

  @Put(':id')
  @RequirePermissions(PERMISSIONS.INVOICES_WRITE)
  update(@Param('id') id: string, @Body() dto: UpdateInvoiceDto, @CurrentUser() user: AuthUser) {
    return this.invoices.update(id, dto, user.id);
  }

  @Post(':id/duplicate')
  @RequirePermissions(PERMISSIONS.INVOICES_WRITE)
  duplicate(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.invoices.duplicate(id, user.id);
  }

  @Post(':id/confirm')
  @RequirePermissions(PERMISSIONS.INVOICES_CONFIRM)
  confirm(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.invoices.confirm(id, user.id);
  }

  @Post(':id/cancel')
  @RequirePermissions(PERMISSIONS.INVOICES_CANCEL)
  cancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.invoices.cancel(id, user.id);
  }

  @Post(':id/payments')
  @RequirePermissions(PERMISSIONS.INVOICES_PAYMENTS)
  addPayment(@Param('id') id: string, @Body() dto: AddInvoicePaymentDto, @CurrentUser() user: AuthUser) {
    return this.invoices.addPayment(id, dto, user.id);
  }
}
