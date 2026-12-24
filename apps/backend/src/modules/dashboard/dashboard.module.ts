import { Module } from '@nestjs/common';
import { DashboardController } from './dashboard.controller';
import { NotificationsController } from './notifications.controller';

@Module({ controllers: [DashboardController, NotificationsController] })
export class DashboardModule {}
