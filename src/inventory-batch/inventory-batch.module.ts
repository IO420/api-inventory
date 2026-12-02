import { Module } from '@nestjs/common';
import { InventoryBatchService } from './inventory-batch.service';
import { InventoryBatchController } from './inventory-batch.controller';
import { InventoryBatch } from './entities/inventory-batch.entity';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports:[TypeOrmModule.forFeature([InventoryBatch])],
  controllers: [InventoryBatchController],
  providers: [InventoryBatchService],
})
export class InventoryBatchModule {}
