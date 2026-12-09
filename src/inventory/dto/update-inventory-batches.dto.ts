import { UpdateProductTypeDto } from '@/product-types/dto/update-product-type.dto';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class UpdateBatchItemDto {
  @IsInt()
  id_batch: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unit_cost?: number;

  @IsOptional()
  @IsString()
  ubication?: string | null;
}

export class UpdateInventoryBatchesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateBatchItemDto)
  batches: UpdateBatchItemDto[];
}

export class UpdateProductDetailDto {
  @Type(() => Number)
  @IsInt()
  id_product: number;

  @Type(() => Number)
  @IsInt()
  id_inventory: number;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  brand?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  sale_price?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minimum_stock?: number;

  @IsOptional()
  @IsArray()
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value.map((item) => (typeof item === 'string' ? { name: item } : item))
      : value,
  )
  @ValidateNested({ each: true })
  @Type(() => UpdateProductTypeDto)
  productTypes?: UpdateProductTypeDto[];
}
