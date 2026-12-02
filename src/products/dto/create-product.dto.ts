import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsNumberString,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateProductDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsNotEmpty()
  id_product_type: number;

  // @Type(() => Number)
  // @IsInt()
  // @Min(1)
  // id_category: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsNotEmpty()
  id_unit: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  brand: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  barcode: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  image?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UploadExcelDto {
  @IsOptional()
  @IsNumberString()
  id_branch?: string;
}