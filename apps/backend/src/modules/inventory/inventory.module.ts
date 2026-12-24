import { Module } from '@nestjs/common';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { ProductImportExportService } from './import-export.service';

@Module({
  controllers: [InventoryController],
  providers: [InventoryService, ProductImportExportService],
  exports: [InventoryService],
})
export class InventoryModule {}
