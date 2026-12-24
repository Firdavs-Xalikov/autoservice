import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SettingsService } from './settings.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { AuditService } from '../audit/audit.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(
    private settings: SettingsService,
    private audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.SETTINGS_READ)
  list() {
    return this.settings.list();
  }

  @Put()
  @RequirePermissions(PERMISSIONS.SETTINGS_WRITE)
  async set(@Body() body: { key: string; value: string }, @CurrentUser() user: AuthUser) {
    // Never allow overwriting secrets via this endpoint
    const result = await this.settings.set(body.key, body.value);
    await this.audit.log({
      userId: user.id,
      action: 'UPDATE',
      entity: 'Setting',
      entityId: body.key,
      meta: { key: body.key },
    });
    return result;
  }
}
