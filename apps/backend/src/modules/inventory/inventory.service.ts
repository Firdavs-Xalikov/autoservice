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
  CreateCategoryDto,
  CreateProductDto,
  CreateSupplierDto,
  MovementQueryDto,
  ProductQueryDto,
  StockAdjustmentDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateSupplierDto,
} from './dto';

@Injectable()
export class InventoryService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  // ── Categories ───────────────────────────────────────────

  listCategories() {
    return this.prisma.category.findMany({
      include: { _count: { select: { products: true } } },
      orderBy: { name: 'asc' },
    });
  }

  createCategory(dto: CreateCategoryDto, userId?: string) {
    return this.prisma.category
      .create({ data: dto })
      .then((c) => {
        this.audit.log({ userId, action: 'CREATE', entity: 'Category', entityId: c.id });
        return c;
      });
  }

  async updateCategory(id: string, dto: UpdateCategoryDto, userId?: string) {
    if (dto.parentId === id) throw new BadRequestException('Category cannot be its own parent');
    const c = await this.prisma.category.update({ where: { id }, data: dto });
    await this.audit.log({ userId, action: 'UPDATE', entity: 'Category', entityId: id });
    return c;
  }

  async removeCategory(id: string, userId?: string) {
    const count = await this.prisma.product.count({ where: { categoryId: id } });
    if (count > 0) throw new BadRequestException('Category has products; reassign them first');
    await this.prisma.category.delete({ where: { id } });
    await this.audit.log({ userId, action: 'DELETE', entity: 'Category', entityId: id });
    return { success: true };
  }

  // ── Suppliers ────────────────────────────────────────────

  listSuppliers(query: { search?: string; page?: number; limit?: number }) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 50, 200);
    const where: Prisma.SupplierWhereInput = query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { phone: { contains: query.search } },
          ],
        }
      : {};
    return Promise.all([
      this.prisma.supplier.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { name: 'asc' },
        include: { _count: { select: { products: true } } },
      }),
      this.prisma.supplier.count({ where }),
    ]).then(([items, total]) => ({ items, total, page, limit, pages: Math.ceil(total / limit) }));
  }

  async createSupplier(dto: CreateSupplierDto, userId?: string) {
    const s = await this.prisma.supplier.create({ data: dto });
    await this.audit.log({ userId, action: 'CREATE', entity: 'Supplier', entityId: s.id });
    return s;
  }

  async updateSupplier(id: string, dto: UpdateSupplierDto, userId?: string) {
    const s = await this.prisma.supplier.update({ where: { id }, data: dto });
    await this.audit.log({ userId, action: 'UPDATE', entity: 'Supplier', entityId: id });
    return s;
  }

  async removeSupplier(id: string, userId?: string) {
    const count = await this.prisma.product.count({ where: { supplierId: id } });
    if (count > 0) throw new BadRequestException('Supplier has products; reassign them first');
    await this.prisma.supplier.delete({ where: { id } });
    await this.audit.log({ userId, action: 'DELETE', entity: 'Supplier', entityId: id });
    return { success: true };
  }

  // ── Products ─────────────────────────────────────────────

  async listProducts(query: ProductQueryDto) {
    const { skip, take, page, limit } = paginateArgs(query);
    const where: Prisma.ProductWhereInput = {
      isArchived: query.includeArchived ? undefined : false,
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.lowStock === 'true' ? {} : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { sku: { contains: query.search, mode: 'insensitive' } },
              { barcode: { contains: query.search } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    // lowStock filter needs raw comparison — handled below if needed
    if (query.lowStock === 'true') {
      const all = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Product" WHERE "stockQty" <= "minStockQty" AND "isArchived" = false
      `;
      const ids = all.map((r) => r.id);
      if (ids.length === 0) return { items: [], total: 0, page, limit, pages: 0 };
      where.id = { in: ids };
      delete (where as any).stockQty;
    }

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take,
        orderBy: { name: 'asc' },
        include: {
          category: { select: { id: true, name: true } },
          supplier: { select: { id: true, name: true } },
        },
      }),
      this.prisma.product.count({ where }),
    ]);
    return { items, total, page, limit, pages: Math.ceil(total / limit) };
  }

  async getProduct(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: true,
        supplier: true,
        movements: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: { user: { select: { firstName: true, lastName: true } } },
        },
      },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async findByBarcode(code: string) {
    const product = await this.prisma.product.findFirst({
      where: { OR: [{ barcode: code }, { sku: code }], isArchived: false },
      include: { category: { select: { name: true } } },
    });
    return product;
  }

  async createProduct(dto: CreateProductDto, userId?: string) {
    const exists = await this.prisma.product.findFirst({
      where: { OR: [{ sku: dto.sku }, ...(dto.barcode ? [{ barcode: dto.barcode }] : [])] },
    });
    if (exists) throw new BadRequestException('SKU or barcode already exists');

    const initialQty = dto.stockQty ?? 0;
    const product = await this.prisma.$transaction(async (tx) => {
      const p = await tx.product.create({
        data: {
          sku: dto.sku,
          barcode: dto.barcode || null,
          name: dto.name,
          description: dto.description,
          categoryId: dto.categoryId || null,
          supplierId: dto.supplierId || null,
          purchasePrice: new Prisma.Decimal(dto.purchasePrice),
          salePrice: new Prisma.Decimal(dto.salePrice),
          stockQty: initialQty,
          minStockQty: dto.minStockQty ?? 5,
        },
      });
      if (initialQty > 0) {
        await tx.inventoryMovement.create({
          data: {
            productId: p.id,
            type: 'RESTOCK',
            qty: initialQty,
            note: 'Initial stock',
            refType: 'MANUAL',
            userId,
          },
        });
      }
      return p;
    });
    await this.audit.log({ userId, action: 'CREATE', entity: 'Product', entityId: product.id });
    await this.checkLowStock(product.id);
    return product;
  }

  async updateProduct(id: string, dto: UpdateProductDto, userId?: string) {
    const data: Prisma.ProductUpdateInput = {
      sku: dto.sku,
      barcode: dto.barcode || null,
      name: dto.name,
      description: dto.description,
      purchasePrice: dto.purchasePrice ? new Prisma.Decimal(dto.purchasePrice) : undefined,
      salePrice: dto.salePrice ? new Prisma.Decimal(dto.salePrice) : undefined,
      minStockQty: dto.minStockQty,
      isArchived: dto.isArchived,
    };
    if (dto.categoryId !== undefined) {
      data.category = dto.categoryId ? { connect: { id: dto.categoryId } } : { disconnect: true };
    }
    if (dto.supplierId !== undefined) {
      data.supplier = dto.supplierId ? { connect: { id: dto.supplierId } } : { disconnect: true };
    }
    const product = await this.prisma.product.update({ where: { id }, data });
    await this.audit.log({ userId, action: 'UPDATE', entity: 'Product', entityId: id });
    return product;
  }

  async archiveProduct(id: string, userId?: string) {
    const product = await this.prisma.product.update({
      where: { id },
      data: { isArchived: true },
    });
    await this.audit.log({ userId, action: 'ARCHIVE', entity: 'Product', entityId: id });
    return product;
  }

  // ── Stock ────────────────────────────────────────────────

  /**
   * Atomically decrement stock. Returns false if insufficient stock.
   * Must be called inside a transaction when combined with other writes.
   */
  async decrementStock(
    tx: Prisma.TransactionClient,
    productId: string,
    qty: number,
    ref: { type: string; id?: string },
    userId?: string,
  ): Promise<boolean> {
    const result = await tx.product.updateMany({
      where: { id: productId, stockQty: { gte: qty } },
      data: { stockQty: { decrement: qty } },
    });
    if (result.count === 0) return false;
    await tx.inventoryMovement.create({
      data: {
        productId,
        type: ref.type === 'RETURN' ? 'RETURN' : ref.type === 'REPAIR' ? 'REPAIR_USE' : 'SALE',
        qty: -qty,
        refType: ref.type,
        refId: ref.id,
        userId,
      },
    });
    return true;
  }

  async incrementStock(
    tx: Prisma.TransactionClient,
    productId: string,
    qty: number,
    ref: { type: string; id?: string; note?: string },
    userId?: string,
  ) {
    await tx.product.update({ where: { id: productId }, data: { stockQty: { increment: qty } } });
    await tx.inventoryMovement.create({
      data: {
        productId,
        type: 'RETURN',
        qty,
        note: ref.note,
        refType: ref.type,
        refId: ref.id,
        userId,
      },
    });
  }

  async adjustStock(dto: StockAdjustmentDto, userId?: string) {
    if (dto.qty === 0) throw new BadRequestException('Quantity cannot be zero');
    const product = await this.prisma.product.findUnique({ where: { id: dto.productId } });
    if (!product) throw new NotFoundException('Product not found');

    const result = await this.prisma.$transaction(async (tx) => {
      if (dto.qty > 0) {
        await this.incrementStock(tx, dto.productId, dto.qty, { type: 'MANUAL', note: dto.note }, userId);
      } else {
        const ok = await this.decrementStock(tx, dto.productId, -dto.qty, { type: 'MANUAL' }, userId);
        if (!ok) throw new BadRequestException('Insufficient stock for this adjustment');
      }
      return tx.product.findUnique({ where: { id: dto.productId } });
    });
    await this.audit.log({
      userId, action: 'STOCK_ADJUST', entity: 'Product', entityId: dto.productId,
      meta: { qty: dto.qty, note: dto.note },
    });
    await this.checkLowStock(dto.productId);
    return result;
  }

  listMovements(query: MovementQueryDto) {
    const { skip, take, page, limit } = paginateArgs(query);
    const where: Prisma.InventoryMovementWhereInput = {
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.type ? { type: query.type as any } : {}),
    };
    return Promise.all([
      this.prisma.inventoryMovement.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          product: { select: { id: true, sku: true, name: true } },
          user: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]).then(([items, total]) => ({ items, total, page, limit, pages: Math.ceil(total / limit) }));
  }

  async lowStock() {
    const products = await this.prisma.$queryRaw<any[]>`
      SELECT p.id, p.sku, p.name, p."stockQty", p."minStockQty",
             c.name AS "categoryName"
      FROM "Product" p
      LEFT JOIN "Category" c ON c.id = p."categoryId"
      WHERE p."stockQty" <= p."minStockQty" AND p."isArchived" = false
      ORDER BY (p."stockQty"::float / NULLIF(p."minStockQty",0)) ASC
    `;
    return products;
  }

  private async checkLowStock(productId: string) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product || product.isArchived) return;
    if (product.stockQty <= product.minStockQty) {
      await this.prisma.notification.create({
        data: {
          type: 'LOW_STOCK',
          title: 'Low stock',
          message: `${product.name} (${product.sku}): ${product.stockQty} pcs left (min ${product.minStockQty})`,
        },
      });
    }
  }
}
