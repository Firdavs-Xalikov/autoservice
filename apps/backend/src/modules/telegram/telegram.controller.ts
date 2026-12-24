import { Controller, Get, Post, Put, Body } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TelegramService } from './telegram.service';
import { SettingsService } from '../settings/settings.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('telegram')
@ApiBearerAuth()
@Controller('telegram')
export class TelegramController {
  constructor(
    private telegram: TelegramService,
    private settings: SettingsService,
    private prisma: PrismaService,
  ) {}

  @Get('status')
  @RequirePermissions(PERMISSIONS.SETTINGS_READ)
  async status() {
    const allowed = await this.settings.getJson<string[]>('telegram_allowed_chat_ids', []);
    return {
      enabled: !!process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_ENABLED === 'true',
      botConfigured: !!process.env.TELEGRAM_BOT_TOKEN,
      allowedChatIds: allowed,
    };
  }

  @Put('allowed-chats')
  @RequirePermissions(PERMISSIONS.SETTINGS_WRITE)
  async setAllowed(@Body() body: { chatIds: string[] }) {
    await this.settings.setJson('telegram_allowed_chat_ids', body.chatIds);
    return { success: true };
  }

  @Post('test')
  @RequirePermissions(PERMISSIONS.SETTINGS_WRITE)
  async test(@Body() body: { chatId?: string }) {
    if (body.chatId) {
      const allowed = await this.settings.getJson<string[]>('telegram_allowed_chat_ids', []);
      if (!allowed.includes(body.chatId)) {
        await this.settings.setJson('telegram_allowed_chat_ids', [...allowed, body.chatId]);
      }
      await this.telegram.broadcast('✅ Test xabari — bot ishlayapti!');
    } else {
      await this.telegram.broadcast('✅ Test xabari — bot ishlayapti!');
    }
    return { success: true };
  }
}
