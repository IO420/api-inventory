import { Controller } from '@nestjs/common';
import { InventoryBatchService } from './inventory-batch.service';

@Controller('inventory-batch')
export class InventoryBatchController {
  constructor(private readonly inventoryBatchService: InventoryBatchService) {}
}
