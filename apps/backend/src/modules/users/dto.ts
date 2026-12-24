import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsArray,
  Min,
  MinLength,
} from 'class-validator';
import { RoleName } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class CreateUserDto {
  @ApiProperty() @IsEmail() email: string;
  @ApiProperty({ minLength: 8 }) @IsString() @MinLength(8) password: string;
  @ApiProperty() @IsString() firstName: string;
  @ApiProperty() @IsString() lastName: string;
  @ApiPropertyOptional() @IsOptional() @IsString() phone?: string;
  @ApiProperty({ enum: RoleName }) @IsEnum(RoleName) role: RoleName;
}

export class UpdateUserDto extends PartialType(CreateUserDto) {
  @ApiPropertyOptional() @IsOptional() @IsString() password?: string;
  @ApiPropertyOptional() @IsOptional() isActive?: boolean;
}

export class UserQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() search?: string;
  @ApiPropertyOptional({ enum: RoleName }) @IsOptional() @IsEnum(RoleName) role?: RoleName;
}

export class CreateEmployeeDto {
  @ApiProperty() @IsString() userId: string;
  @ApiPropertyOptional() @IsOptional() @IsString() position?: string;
  @ApiPropertyOptional() @IsOptional() hireDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() salary?: string;
}

export class UpdateEmployeeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() position?: string;
  @ApiPropertyOptional() @IsOptional() hireDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() salary?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() status?: string;
}

export class CreateSalaryDto {
  @ApiProperty() @IsString() employeeId: string;
  @ApiProperty() @IsInt() @Min(1) month: number;
  @ApiProperty() @IsInt() @Min(2000) year: number;
  @ApiProperty() @IsString() amount: string;
  @ApiPropertyOptional() @IsOptional() @IsString() bonus?: string;
}
