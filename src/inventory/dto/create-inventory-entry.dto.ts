import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class NewSupplierDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsString()
  @IsNotEmpty()
  address: string;

  @IsEmail()
  email: string;

  @IsBoolean()
  @IsOptional()
  active?: boolean = true;
}

export class CreateInventoryEntryDto {
  @IsInt()
  @Min(1)
  @IsOptional()
  branchId?: number;

  @IsInt()
  @Min(1)
  productId: number;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsNumber()
  @Min(0)
  purchaseCost: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  salePrice?: number | null;

  @IsInt()
  @Min(0)
  @IsOptional()
  minimum_stock?: number;

  @IsString()
  @IsOptional()
  ubication?: string;

  @IsInt()
  @IsOptional()
  supplierId?: number | null;

  @ValidateNested()
  @Type(() => NewSupplierDto)
  @IsOptional()
  newSupplier?: NewSupplierDto | null;
}
