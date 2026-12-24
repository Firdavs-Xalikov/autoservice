import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../../prisma/prisma.service';

export interface ImportRow {
  sku: string;
  barcode?: string;
  name: string;
  category?: string;
  supplier?: string;
  purchasePrice: number;
  salePrice: number;
  stockQty: number;
  minStockQty: number;
}

export interface ImportResult {
  created: number;
  updated: number;
  errors: { row: number; message: string }[];
}

@Injectable()
export class ProductImportExportService {
  constructor(private prisma: PrismaService) {}

  async exportExcel(): Promise<Buffer> {
    const products = await this.prisma.product.findMany({
      where: { isArchived: false },
      include: { category: true, supplier: true },
      orderBy: { sku: 'asc' },
    });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Products');
    ws.columns = [
      { header: 'SKU', key: 'sku', width: 16 },
      { header: 'Barcode', key: 'barcode', width: 18 },
      { header: 'Name', key: 'name', width: 35 },
      { header: 'Category', key: 'category', width: 20 },
      { header: 'Supplier', key: 'supplier', width: 25 },
      { header: 'Purchase Price (UZS)', key: 'purchasePrice', width: 20 },
      { header: 'Sale Price (UZS)', key: 'salePrice', width: 18 },
      { header: 'Stock', key: 'stockQty', width: 10 },
      { header: 'Min Stock', key: 'minStockQty', width: 10 },
    ];
    ws.getRow(1).font = { bold: true };
    for (const p of products) {
      ws.addRow({
        sku: p.sku,
        barcode: p.barcode ?? '',
        name: p.name,
        category: p.category?.name ?? '',
        supplier: p.supplier?.name ?? '',
        purchasePrice: Number(p.purchasePrice),
        salePrice: Number(p.salePrice),
        stockQty: p.stockQty,
        minStockQty: p.minStockQty,
      });
    }
    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  }

  async importExcel(buffer: Buffer, userId?: string): Promise<ImportResult> {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.worksheets[0];
    if (!ws) throw new BadRequestException('Empty workbook');

    const rows: ImportRow[] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return; // header
      const get = (i: number) => {
        const v = row.getCell(i).value;
        return v == null ? '' : String(v).trim();
      };
      rows.push({
        sku: get(1),
        barcode: get(2) || undefined,
        name: get(3),
        category: get(4) || undefined,
        supplier: get(5) || undefined,
        purchasePrice: parseFloat(get(6)) || 0,
        salePrice: parseFloat(get(7)) || 0,
        stockQty: parseInt(get(8), 10) || 0,
        minStockQty: parseInt(get(9), 10) || 0,
      });
      // keep row index via rows.length
      (rows[rows.length - 1] as any).rowNumber = rowNumber;
    });

    const result: ImportResult = { created: 0, updated: 0, errors: [] };

    // Cache categories/suppliers by name
    const categories = await this.prisma.category.findMany();
    const suppliers = await this.prisma.supplier.findMany();
    const catMap = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
    const supMap = new Map(suppliers.map((s) => [s.name.toLowerCase(), s.id]));

    for (const row of rows as any[]) {
      try {
        if (!row.sku || !row.name) throw new Error('SKU and Name are required');
        if (!(row.purchasePrice >= 0) || !(row.salePrice >= 0)) throw new Error('Invalid prices');

        let categoryId = row.category ? catMap.get(row.category.toLowerCase()) : undefined;
        if (row.category && !categoryId) {
          const c = await this.prisma.category.create({ data: { name: row.category } });
          catMap.set(row.category.toLowerCase(), c.id);
          categoryId = c.id;
        }
        let supplierId = row.supplier ? supMap.get(row.supplier.toLowerCase()) : undefined;
        if (row.supplier && !supplierId) {
          const s = await this.prisma.supplier.create({ data: { name: row.supplier } });
          supMap.set(row.supplier.toLowerCase(), s.id);
          supplierId = s.id;
        }

        const existing = await this.prisma.product.findUnique({ where: { sku: row.sku } });
        const data = {
          sku: row.sku,
          barcode: row.barcode || null,
          name: row.name,
          categoryId: categoryId ?? null,
          supplierId: supplierId ?? null,
          purchasePrice: new Prisma.Decimal(row.purchasePrice),
          salePrice: new Prisma.Decimal(row.salePrice),
          minStockQty: row.minStockQty || 0,
        };
        if (existing) {
          await this.prisma.product.update({ where: { id: existing.id }, data });
          result.updated++;
        } else {
          await this.prisma.$transaction(async (tx) => {
            const p = await tx.product.create({
              data: { ...data, stockQty: row.stockQty || 0 },
            });
            if ((row.stockQty || 0) > 0) {
              await tx.inventoryMovement.create({
                data: {
                  productId: p.id,
                  type: 'RESTOCK',
                  qty: row.stockQty,
                  note: 'Excel import',
                  refType: 'IMPORT',
                  userId,
                },
              });
            }
          });
          result.created++;
        }
      } catch (e: any) {
        result.errors.push({ row: row.rowNumber ?? 0, message: e.message ?? 'Unknown error' });
      }
    }
    return result;
  }
}
