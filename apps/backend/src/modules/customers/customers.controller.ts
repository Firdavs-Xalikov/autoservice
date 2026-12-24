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
import { CustomersService } from './customers.service';
import {
  CreateCustomerDto,
  CreateVehicleDto,
  CustomerQueryDto,
  UpdateCustomerDto,
  UpdateVehicleDto,
} from './dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('customers')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private customers: CustomersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  list(@Query() query: CustomerQueryDto) {
    return this.customers.list(query);
  }

  @Get('search')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  search(@Query('q') q: string) {
    return this.customers.search(q);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  get(@Param('id') id: string) {
    return this.customers.get(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
  create(@Body() dto: CreateCustomerDto, @CurrentUser() user: AuthUser) {
    return this.customers.create(dto, user.id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
  update(@Param('id') id: string, @Body() dto: UpdateCustomerDto, @CurrentUser() user: AuthUser) {
    return this.customers.update(id, dto, user.id);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.customers.remove(id, user.id);
  }

  // ── Vehicles (nested under customer) ─────────────────────

  @Post(':id/vehicles')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
  createVehicle(@Param('id') customerId: string, @Body() dto: Omit<CreateVehicleDto, 'customerId'>, @CurrentUser() user: AuthUser) {
    return this.customers.createVehicle({ ...dto, customerId }, user.id);
  }

  @Patch('vehicles/:vehicleId')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
  updateVehicle(@Param('vehicleId') id: string, @Body() dto: UpdateVehicleDto, @CurrentUser() user: AuthUser) {
    return this.customers.updateVehicle(id, dto, user.id);
  }

  @Delete('vehicles/:vehicleId')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
  removeVehicle(@Param('vehicleId') id: string, @CurrentUser() user: AuthUser) {
    return this.customers.removeVehicle(id, user.id);
  }
}
