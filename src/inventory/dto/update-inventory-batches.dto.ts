import { Type } from 'class-transformer';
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