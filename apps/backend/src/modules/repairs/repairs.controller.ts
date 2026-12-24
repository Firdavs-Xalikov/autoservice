import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RepairsService } from './repairs.service';
import {
  AddPartDto,
  AddServiceDto,
  CreateRepairOrderDto,
  RepairPaymentDto,
  RepairQueryDto,
  StatusDto,
  UpdateRepairOrderDto,
} from './dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('repairs')
@ApiBearerAuth()
@Controller('repair-orders')
export class RepairsController {
  constructor(private repairs: RepairsService) {}

  @Post()
  @RequirePermissions(PERMISSIONS.REPAIRS_WRITE)
  create(@Body() dto: CreateRepairOrderDto, @CurrentUser() u: AuthUser) {
    return this.repairs.create(dto, u.id);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.REPAIRS_READ)
  list(@Query() query: RepairQueryDto) {
    return this.repairs.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.REPAIRS_READ)
  get(@Param('id') id: string) {
    return this.repairs.get(id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.REPAIRS_WRITE)
  update(@Param('id') id: string, @Body() dto: UpdateRepairOrderDto, @CurrentUser() u: AuthUser) {
    return this.repairs.update(id, dto, u.id);
  }

  @Post(':id/status')
  @RequirePermissions(PERMISSIONS.REPAIRS_STATUS)
  status(@Param('id') id: string, @Body() dto: StatusDto, @CurrentUser() u: AuthUser) {
    return this.repairs.changeStatus(id, dto, u.id);
  }

  @Post(':id/services')
  @RequirePermissions(PERMISSIONS.REPAIRS_WRITE)
  addService(@Param('id') id: string, @Body() dto: AddServiceDto, @CurrentUser() u: AuthUser) {
    return this.repairs.addService(id, dto, u.id);
  }

  @Delete(':id/services/:serviceId')
  @RequirePermissions(PERMISSIONS.REPAIRS_WRITE)
  removeService(@Param('id') id: string, @Param('serviceId') sid: string, @CurrentUser() u: AuthUser) {
    return this.repairs.removeService(id, sid, u.id);
  }

  @Post(':id/parts')
  @RequirePermissions(PERMISSIONS.REPAIRS_WRITE)
  addPart(@Param('id') id: string, @Body() dto: AddPartDto, @CurrentUser() u: AuthUser) {
    return this.repairs.addPart(id, dto, u.id);
  }

  @Delete(':id/parts/:partId')
  @RequirePermissions(PERMISSIONS.REPAIRS_WRITE)
  removePart(@Param('id') id: string, @Param('partId') pid: string, @CurrentUser() u: AuthUser) {
    return this.repairs.removePart(id, pid, u.id);
  }

  @Post(':id/payments')
  @RequirePermissions(PERMISSIONS.PAYMENTS_CREATE)
  addPayment(@Param('id') id: string, @Body() dto: RepairPaymentDto, @CurrentUser() u: AuthUser) {
    return this.repairs.addPayment(id, dto, u.id);
  }
}
