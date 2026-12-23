import { PartialType } from '@nestjs/mapped-types';
import { CreateProductTypeDto } from './create-product-type.dto';
import { IsBoolean, IsInt, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateProductTypeDto extends PartialType(CreateProductTypeDto) {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  id_product_type?: number;
}

export class UpdateProductTypeActiveDto {
  @IsBoolean()
  active: boolean;
}
