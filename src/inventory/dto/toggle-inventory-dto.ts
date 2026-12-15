import { IsBoolean, IsInt, IsPositive } from 'class-validator';

export class ToggleInventoryByProductTypeDto {
  @IsInt()
  @IsPositive()
  id_product_type: number;

  @IsBoolean()
  active: boolean;
}