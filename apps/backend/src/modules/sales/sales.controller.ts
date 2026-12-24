import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SalesService } from './sales.service';
import { CreateSaleDto, RefundDto, SaleQueryDto } from './dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('sales')
@ApiBearerAuth()
@Controller('sales')
export class SalesController {
  constructor(private sales: SalesService) {}

  @Post()
  @RequirePermissions(PERMISSIONS.SALES_CREATE)
  create(@Body() dto: CreateSaleDto, @CurrentUser() user: AuthUser) {
    return this.sales.create(dto, user.id);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.SALES_READ)
  list(@Query() query: SaleQueryDto) {
    return this.sales.list(query);
  }

  @Get('register-report')
  @RequirePermissions(PERMISSIONS.SALES_READ)
  registerReport(@Query('date') date?: string) {
    return this.sales.registerReport(date);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.SALES_READ)
  get(@Param('id') id: string) {
    return this.sales.get(id);
  }

  @Post(':id/refund')
  @RequirePermissions(PERMISSIONS.SALES_REFUND)
  refund(@Param('id') id: string, @Body() dto: RefundDto, @CurrentUser() user: AuthUser) {
    return this.sales.refund(id, dto, user.id);
  }
}
