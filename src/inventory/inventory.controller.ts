import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { JwtAuthGuard } from '@/operations/jwt-auth.guard';
import { CreateInventoryEntryDto } from './dto/create-inventory-entry.dto';
import {
  UpdateInventoryBatchesDto,
  UpdateProductDetailDto,
} from './dto/update-inventory-batches.dto';
import { ToggleInventoryByProductTypeDto } from './dto/toggle-inventory-dto';

export interface AuthenticatedUser {
  userId: string;
  userName: string;
  branch: number;
}

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @UseGuards(JwtAuthGuard)
  @Get('search/:name')
  async search(
    @Param('name') name: string,
    @Req() req: { user: AuthenticatedUser },
  ) {
    if (!name || name.trim() === '') {
      throw new BadRequestException('you cant search nothing');
    }
    const branchIds = Array.isArray(req.user.branch)
      ? req.user.branch.map(Number)
      : [Number(req.user.branch)];

    return this.inventoryService.searchByName(name.trim(), branchIds);
  }

  @UseGuards(JwtAuthGuard)
  @Get('countInventory')
  async inventory(@Req() req: { user: AuthenticatedUser }) {
    return this.inventoryService.inventory(req.user.branch);
  }

  @UseGuards(JwtAuthGuard)
  @Get('low-stock')
  async getLowStockCount(@Req() req: { user: AuthenticatedUser }) {
    const count = await this.inventoryService.countLowStockProducts(
      req.user.branch,
    );
    return count;
  }

  @UseGuards(JwtAuthGuard)
  @Get('low-stock/products')
  async getLowStockProducts(@Req() req: { user: AuthenticatedUser }) {
    return this.inventoryService.getLowStockProducts(req.user.branch);
  }

  @Get('catalog')
  async getCatalog(
    @Query('branchId') branchId: string,
    @Query('categoryId') categoryId?: string,
  ) {
    const parsedBranchId = Number(branchId);

    if (!Number.isInteger(parsedBranchId) || parsedBranchId <= 0) {
      throw new BadRequestException('El ID de sucursal no es válido.');
    }

    let parsedCategoryId: number | undefined;

    if (categoryId !== undefined) {
      parsedCategoryId = Number(categoryId);

      if (!Number.isInteger(parsedCategoryId) || parsedCategoryId <= 0) {
        throw new BadRequestException('El ID de categoría no es válido.');
      }
    }

    return this.inventoryService.getCatalog(parsedBranchId, parsedCategoryId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('/:id')
  async product(
    @Param('id') id: number,
    @Req() req: { user: AuthenticatedUser },
  ) {
    const branchId = Array.isArray(req.user.branch)
      ? Number(req.user.branch[0])
      : Number(req.user.branch);

    return this.inventoryService.product(id, branchId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('entry')
  async registerEntry(
    @Body() dto: CreateInventoryEntryDto,
    @Req() req: { user: AuthenticatedUser },
  ) {
    const allowedBranches = Array.isArray(req.user.branch)
      ? req.user.branch.map(Number)
      : req.user?.branch !== undefined
        ? [Number(req.user.branch)]
        : [];

    if (allowedBranches.length === 0) {
      throw new BadRequestException(
        'El usuario autenticado no tiene sucursales asignadas.',
      );
    }

    const targetBranchId = dto.branchId ?? allowedBranches[0];

    if (!allowedBranches.includes(targetBranchId)) {
      throw new ForbiddenException(
        'No tienes permisos para registrar inventario en esta sucursal.',
      );
    }

    return this.inventoryService.registerEntry(dto, targetBranchId);
  }

  @Patch('product-detail')
  async updateProductDetail(
    @Body() dto: UpdateProductDetailDto,
    @Req() req: any,
  ) {
    const branchId = Number(req.user?.id_branch ?? req.user?.branchId ?? 0);
    return this.inventoryService.updateProductDetail(dto, branchId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('batches')
  async updateBatches(
    @Body() dto: UpdateInventoryBatchesDto,
    @Req() req: { user: AuthenticatedUser },
  ) {
    const branchId = Array.isArray(req.user.branch)
      ? Number(req.user.branch[0])
      : Number(req.user.branch);

    return this.inventoryService.updateBatches(dto.batches, branchId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('product-type/status')
  async toggleStatusByProductType(
    @Body() dto: ToggleInventoryByProductTypeDto,
    @Req() req: { user: AuthenticatedUser },
  ) {
    const branchId = Array.isArray(req.user.branch)
      ? Number(req.user.branch[0])
      : Number(req.user.branch);

    if (!branchId) {
      throw new BadRequestException(
        'El usuario autenticado no tiene una sucursal asignada.',
      );
    }

    return this.inventoryService.toggleStatusByProductType(dto, branchId);
  }
}
