import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RolesService } from './roles.service';
import {
  CreateEmployeeDto,
  CreateSalaryDto,
  UpdateEmployeeDto,
} from './dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('employees')
@ApiBearerAuth()
@Controller()
export class RolesController {
  constructor(private service: RolesService) {}

  @Get('roles')
  @RequirePermissions(PERMISSIONS.ROLES_READ)
  listRoles() {
    return this.service.listRoles();
  }

  @Put('roles/:name/permissions')
  @RequirePermissions(PERMISSIONS.ROLES_WRITE)
  setPermissions(@Param('name') name: string, @Body('permissions') permissions: string[]) {
    return this.service.upsertRolePermissions(name, permissions);
  }

  @Get('employees')
  @RequirePermissions(PERMISSIONS.EMPLOYEES_READ)
  listEmployees(@Query() query: any) {
    return this.service.listEmployees(query);
  }

  @Post('employees')
  @RequirePermissions(PERMISSIONS.EMPLOYEES_WRITE)
  createEmployee(@Body() dto: CreateEmployeeDto) {
    return this.service.createEmployee(dto);
  }

  @Patch('employees/:id')
  @RequirePermissions(PERMISSIONS.EMPLOYEES_WRITE)
  updateEmployee(@Param('id') id: string, @Body() dto: UpdateEmployeeDto) {
    return this.service.updateEmployee(id, dto);
  }

  @Get('employees/:id/stats')
  @RequirePermissions(PERMISSIONS.EMPLOYEES_READ)
  employeeStats(@Param('id') id: string) {
    return this.service.employeeStats(id);
  }

  @Get('salaries')
  @RequirePermissions(PERMISSIONS.SALARIES_READ)
  listSalaries(@Query() query: any) {
    return this.service.listSalaries(query);
  }

  @Post('salaries')
  @RequirePermissions(PERMISSIONS.SALARIES_WRITE)
  createSalary(@Body() dto: CreateSalaryDto) {
    return this.service.createSalary(dto);
  }

  @Post('salaries/:id/pay')
  @RequirePermissions(PERMISSIONS.SALARIES_WRITE)
  paySalary(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.paySalary(id, user.id);
  }
}
