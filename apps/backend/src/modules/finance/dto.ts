import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsNumberString, IsOptional, IsString, Min } from 'class-validator';
import { ExpenseType, PaymentMethod } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class CreateExpenseCategoryDto {
  @ApiProperty() @IsString() name: string;
}

export class CreateExpenseDto {
  @ApiPropertyOptional() @IsOptional() @IsString() categoryId?: string;
  @ApiProperty({ enum: ExpenseType }) @IsEnum(ExpenseType) type: ExpenseType;
  @ApiProperty() @IsNumberString() amount: string;
  @ApiProperty() @IsString() description: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() expenseDate?: string;
}

export class ExpenseQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() to?: string;
  @ApiPropertyOptional() @IsOptional() @IsEnum(ExpenseType) type?: ExpenseType;
  @ApiPropertyOptional() @IsOptional() @IsString() search?: string;
}

export class DebtQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() status?: string;
}

export class PayDebtDto {
  @ApiProperty() @IsNumberString() amount: string;
  @ApiProperty({ enum: PaymentMethod }) @IsEnum(PaymentMethod) method: PaymentMethod;
  @ApiPropertyOptional() @IsOptional() @IsString() note?: string;
}

export class ReportQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() groupBy?: 'day' | 'month' | 'year';
}
