import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString,
  Min, ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { PaymentMethod } from '@prisma/client';

export class InvoiceItemDto {
  @IsOptional() @IsString() productId?: string;
  @IsString() name!: string;
  @IsOptional() @IsString() nameRu?: string;
  @IsOptional() @IsString() nameUz?: string;
  @IsOptional() @IsString() sku?: string;
  @IsOptional() @IsString() article?: string;
  @IsInt() @Min(1) qty!: number;
  @IsOptional() @IsNumber() priceUsd?: number;
  @IsOptional() @IsNumber() priceUzs?: number;
  @IsOptional() @IsNumber() @Min(0) discount?: number;
}

export class CreateInvoiceDto {
  @IsOptional() @IsString() customerId?: string;
  @IsOptional() @IsString() customerName?: string;
  @IsOptional() @IsString() customerPhone?: string;
  @IsOptional() @IsString() contractNumber?: string;
  @IsOptional() @IsString() warehouse?: string;
  @IsOptional() @IsIn(['UZS', 'USD']) currency?: 'UZS' | 'USD';
  @IsOptional() @IsNumber() @Min(0) exchangeRate?: number;
  @IsOptional() @IsNumber() @Min(0) discount?: number;
  @IsOptional() @IsString() note?: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => InvoiceItemDto)
  items!: InvoiceItemDto[];
}

export class UpdateInvoiceDto extends CreateInvoiceDto {
  declare items: InvoiceItemDto[];
}

export class InvoiceQueryDto extends PaginationDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsIn(['DRAFT', 'CONFIRMED', 'CANCELLED']) status?: string;
  @IsOptional() @IsIn(['UNPAID', 'PARTIALLY_PAID', 'PAID']) paymentStatus?: string;
  @IsOptional() @IsString() warehouse?: string;
  @IsOptional() @IsString() responsibleId?: string;
  @IsOptional() @IsString() from?: string;
  @IsOptional() @IsString() to?: string;
}

export class AddInvoicePaymentDto {
  @IsNumber() @Min(0.01) amount!: number;
  @IsIn(['CASH', 'CARD', 'TRANSFER', 'MIXED']) method!: PaymentMethod;
  @IsOptional() @IsString() note?: string;
}
