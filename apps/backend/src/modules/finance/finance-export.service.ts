import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { FinanceService } from './finance.service';

@Injectable()
export class FinanceExportService {
  constructor(private finance: FinanceService) {}

  async exportExcel(query: any): Promise<Buffer> {
    const report = await this.finance.financialReport(query);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Financial Report');
    ws.columns = [{ width: 35 }, { width: 25 }];
    const add = (k: string, v: any) => ws.addRow([k, String(v)]);

    ws.addRow(['Auto Service — Financial Report']).font = { bold: true, size: 14 };
    ws.addRow([`Period: ${report.period.from.toISOString().slice(0, 10)} — ${report.period.to.toISOString().slice(0, 10)}`]);
    ws.addRow([]);
    add('Sales revenue (UZS)', report.sales.revenue.toFixed(2));
    add('Sales count', report.sales.count);
    add('Repair orders revenue (UZS)', report.repairs.revenue.toFixed(2));
    add('Total revenue (UZS)', report.totalRevenue.toFixed(2));
    add('Cost of goods sold (UZS)', report.cogs.toFixed(2));
    add('Gross profit (UZS)', report.grossProfit.toFixed(2));
    add('Expenses (UZS)', report.expenses.total.toFixed(2));
    add('Net profit (UZS)', report.netProfit.toFixed(2));
    ws.addRow([]);
    ws.addRow(['Expenses by type']).font = { bold: true };
    for (const e of report.expenses.byType) add(e.type, e.amount.toFixed(2));
    ws.addRow([]);
    ws.addRow(['Payments by method']).font = { bold: true };
    for (const p of report.paymentsByMethod) add(p.method, p.total.toFixed(2));

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  }

  async exportPdf(query: any): Promise<Buffer> {
    const report = await this.finance.financialReport(query);
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50 });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(18).text('Auto Service — Financial Report', { align: 'center' });
      doc.moveDown(0.5);
      doc.fontSize(10).text(
        `Period: ${report.period.from.toISOString().slice(0, 10)} — ${report.period.to.toISOString().slice(0, 10)}   Currency: UZS`,
        { align: 'center' },
      );
      doc.moveDown();

      const row = (label: string, value: string) => {
        doc.fontSize(11).text(label, 50, doc.y, { continued: false });
        doc.fontSize(11).text(value, 300, doc.y - 14, { align: 'right' });
        doc.moveDown(0.4);
      };

      doc.fontSize(13).text('Summary', { underline: true });
      doc.moveDown(0.5);
      row('Sales revenue', `${report.sales.revenue.toFixed(2)} UZS (${report.sales.count} sales)`);
      row('Repair revenue', `${report.repairs.revenue.toFixed(2)} UZS (${report.repairs.count} orders)`);
      row('Total revenue', `${report.totalRevenue.toFixed(2)} UZS`);
      row('Cost of goods sold', `${report.cogs.toFixed(2)} UZS`);
      row('Gross profit', `${report.grossProfit.toFixed(2)} UZS`);
      row('Total expenses', `${report.expenses.total.toFixed(2)} UZS`);
      doc.fontSize(14).text(`Net profit: ${report.netProfit.toFixed(2)} UZS`, { align: 'right' });
      doc.moveDown();

      doc.fontSize(13).text('Expenses by type', { underline: true });
      doc.moveDown(0.3);
      for (const e of report.expenses.byType) row(e.type, `${e.amount.toFixed(2)} UZS`);
      doc.moveDown();

      doc.fontSize(13).text('Payments by method', { underline: true });
      doc.moveDown(0.3);
      for (const p of report.paymentsByMethod) row(p.method, `${p.total.toFixed(2)} UZS`);

      doc.fontSize(8).text(`Generated: ${new Date().toISOString()}`, { align: 'center' });
      doc.end();
    });
  }
}
