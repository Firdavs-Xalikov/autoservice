import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaymentMethod, RepairStatus } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class RepairServiceInputDto {
  @ApiProperty() @IsString() name: string;
  @ApiProperty() @IsNumberString() price: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) qty?: number;
}

export class RepairPartInputDto {
  @ApiProperty() @IsString() productId: string;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) qty: number;
  @ApiPropertyOptional() @IsOptional() @IsNumberString() unitPrice?: string; // defaults to product.salePrice
}

export class CreateRepairOrderDto {
  @ApiProperty() @IsString() customerId: string;
  @ApiProperty() @IsString() vehicleId: string;
  @ApiProperty() @IsString() description: string;
  @ApiPropertyOptional() @IsOptional() @IsString() mechanicId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() expectedDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() internalNotes?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() customerNotes?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumberString() discount?: string;
  @ApiPropertyOptional({ type: [RepairServiceInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RepairServiceInputDto)
  services?: RepairServiceInputDto[];
  @ApiPropertyOptional({ type: [RepairPartInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RepairPartInputDto)
  parts?: RepairPartInputDto[];
}

export class UpdateRepairOrderDto extends PartialType(CreateRepairOrderDto) {}

export class RepairQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsEnum(RepairStatus) status?: RepairStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() search?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() mechanicId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() to?: string;
}

export class StatusDto {
  @ApiProperty({ enum: RepairStatus }) @IsEnum(RepairStatus) status: RepairStatus;
}

export class AddServiceDto {
  @ApiProperty() @IsString() name: string;
  @ApiProperty() @IsNumberString() price: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) qty?: number;
}

export class AddPartDto {
  @ApiProperty() @IsString() productId: string;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) qty: number;
  @ApiPropertyOptional() @IsOptional() @IsNumberString() unitPrice?: string;
}

export class RepairPaymentDto {
  @ApiProperty() @IsNumberString() amount: string;
  @ApiProperty({ enum: PaymentMethod }) @IsEnum(PaymentMethod) method: PaymentMethod;
  @ApiPropertyOptional() @IsOptional() @IsString() note?: string;
}
