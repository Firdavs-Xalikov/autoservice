import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { InventoryService } from './inventory.service';
import { ProductImportExportService } from './import-export.service';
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
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../audit/audit.service';

@ApiTags('inventory')
@ApiBearerAuth()
@Controller()
export class InventoryController {
  constructor(
    private inventory: InventoryService,
    private io: ProductImportExportService,
    private audit: AuditService,
  ) {}

  // ── Categories ───────────────────────────────────────────

  @Get('categories')
  @RequirePermissions(PERMISSIONS.CATEGORIES_READ)
  categories() {
    return this.inventory.listCategories();
  }

  @Post('categories')
  @RequirePermissions(PERMISSIONS.CATEGORIES_WRITE)
  createCategory(@Body() dto: CreateCategoryDto, @CurrentUser() u: AuthUser) {
    return this.inventory.createCategory(dto, u.id);
  }

  @Patch('categories/:id')
  @RequirePermissions(PERMISSIONS.CATEGORIES_WRITE)
  updateCategory(@Param('id') id: string, @Body() dto: UpdateCategoryDto, @CurrentUser() u: AuthUser) {
    return this.inventory.updateCategory(id, dto, u.id);
  }

  @Delete('categories/:id')
  @RequirePermissions(PERMISSIONS.CATEGORIES_WRITE)
  removeCategory(@Param('id') id: string, @CurrentUser() u: AuthUser) {
    return this.inventory.removeCategory(id, u.id);
  }

  // ── Suppliers ────────────────────────────────────────────

  @Get('suppliers')
  @RequirePermissions(PERMISSIONS.SUPPLIERS_READ)
  suppliers(@Query() query: any) {
    return this.inventory.listSuppliers(query);
  }

  @Post('suppliers')
  @RequirePermissions(PERMISSIONS.SUPPLIERS_WRITE)
  createSupplier(@Body() dto: CreateSupplierDto, @CurrentUser() u: AuthUser) {
    return this.inventory.createSupplier(dto, u.id);
  }

  @Patch('suppliers/:id')
  @RequirePermissions(PERMISSIONS.SUPPLIERS_WRITE)
  updateSupplier(@Param('id') id: string, @Body() dto: UpdateSupplierDto, @CurrentUser() u: AuthUser) {
    return this.inventory.updateSupplier(id, dto, u.id);
  }

  @Delete('suppliers/:id')
  @RequirePermissions(PERMISSIONS.SUPPLIERS_WRITE)
  removeSupplier(@Param('id') id: string, @CurrentUser() u: AuthUser) {
    return this.inventory.removeSupplier(id, u.id);
  }

  // ── Products ─────────────────────────────────────────────

  @Get('products')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  products(@Query() query: ProductQueryDto) {
    return this.inventory.listProducts(query);
  }

  @Get('products/low-stock')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  lowStock() {
    return this.inventory.lowStock();
  }

  @Get('products/barcode/:code')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  byBarcode(@Param('code') code: string) {
    return this.inventory.findByBarcode(code);
  }

  @Get('products/:id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  product(@Param('id') id: string) {
    return this.inventory.getProduct(id);
  }

  @Post('products')
  @RequirePermissions(PERMISSIONS.PRODUCTS_WRITE)
  createProduct(@Body() dto: CreateProductDto, @CurrentUser() u: AuthUser) {
    return this.inventory.createProduct(dto, u.id);
  }

  @Patch('products/:id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_WRITE)
  updateProduct(@Param('id') id: string, @Body() dto: UpdateProductDto, @CurrentUser() u: AuthUser) {
    return this.inventory.updateProduct(id, dto, u.id);
  }

  @Delete('products/:id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_ARCHIVE)
  archiveProduct(@Param('id') id: string, @CurrentUser() u: AuthUser) {
    return this.inventory.archiveProduct(id, u.id);
  }

  @Post('products/:id/adjust')
  @RequirePermissions(PERMISSIONS.INVENTORY_ADJUST)
  adjust(@Param('id') id: string, @Body() dto: Omit<StockAdjustmentDto, 'productId'>, @CurrentUser() u: AuthUser) {
    return this.inventory.adjustStock({ ...dto, productId: id }, u.id);
  }

  // ── Import / Export ──────────────────────────────────────

  @Get('products-export')
  @RequirePermissions(PERMISSIONS.PRODUCTS_EXPORT)
  async exportExcel(@Res() res: Response, @CurrentUser() u: AuthUser) {
    const buffer = await this.io.exportExcel();
    await this.audit.log({ userId: u.id, action: 'EXPORT', entity: 'Product', meta: { format: 'xlsx' } });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=products.xlsx');
    res.send(buffer);
  }

  @Post('products-import')
  @RequirePermissions(PERMISSIONS.PRODUCTS_IMPORT)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  async importExcel(@UploadedFile() file: any, @CurrentUser() u: AuthUser) {
    if (!file) throw new BadRequestException('No file uploaded');
    const result = await this.io.importExcel(file.buffer, u.id);
    await this.audit.log({
      userId: u.id, action: 'IMPORT', entity: 'Product',
      meta: { created: result.created, updated: result.updated, errors: result.errors.length },
    });
    return result;
  }

  // ── Movements ────────────────────────────────────────────

  @Get('inventory/movements')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  movements(@Query() query: MovementQueryDto) {
    return this.inventory.listMovements(query);
  }
}
