import { Module } from '@nestjs/common';
import { RepairsController } from './repairs.controller';
import { RepairsService } from './repairs.service';
import { InventoryModule } from '../inventory/inventory.module';
import { TelegramModule } from '../telegram/telegram.module';

@Module({
  imports: [InventoryModule, TelegramModule],
  controllers: [RepairsController],
  providers: [RepairsService],
  exports: [RepairsService],
})
export class RepairsModule {}
