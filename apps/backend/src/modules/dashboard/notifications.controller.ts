import { Controller, Get, Patch, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.NOTIFICATIONS_READ)
  async list(@CurrentUser() user: AuthUser, @Query('unread') unread?: string) {
    const items = await this.prisma.notification.findMany({
      where: {
        OR: [{ userId: null }, { userId: user.id }],
        ...(unread === 'true' ? { isRead: false } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const unreadCount = await this.prisma.notification.count({
      where: { OR: [{ userId: null }, { userId: user.id }], isRead: false },
    });
    return { items, unreadCount };
  }

  @Patch(':id/read')
  @RequirePermissions(PERMISSIONS.NOTIFICATIONS_READ)
  markRead(@Param('id') id: string) {
    return this.prisma.notification.update({ where: { id }, data: { isRead: true } });
  }

  @Patch('read-all')
  @RequirePermissions(PERMISSIONS.NOTIFICATIONS_READ)
  async markAllRead(@CurrentUser() user: AuthUser) {
    await this.prisma.notification.updateMany({
      where: { OR: [{ userId: null }, { userId: user.id }], isRead: false },
      data: { isRead: true },
    });
    return { success: true };
  }
}
