import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { FinanceExportService } from './finance-export.service';

@Module({
  controllers: [FinanceController],
  providers: [FinanceService, FinanceExportService],
  exports: [FinanceService],
})
export class FinanceModule {}
