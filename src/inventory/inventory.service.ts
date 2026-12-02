import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import MeiliSearch from 'meilisearch';

import { Inventory } from './entities/inventory.entity';
import { Product } from '@/products/entities/product.entity';
import { Supplier } from '@/suppliers/entities/supplier.entity';
import { CreateInventoryEntryDto } from './dto/create-inventory-entry.dto';
import { InventoryBatch } from '@/inventory-batch/entities/inventory-batch.entity';

@Injectable()
export class InventoryService {
  private meiliClient: MeiliSearch;

  constructor(
    @InjectRepository(Inventory)
    private readonly inventoryRepository: Repository<Inventory>,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {
    this.meiliClient = new MeiliSearch({
      host: this.configService.getOrThrow<string>('MEILISEARCH_HOST'),
      apiKey: this.configService.getOrThrow<string>('MEILISEARCH_KEY'),
    });
  }

  async searchByName(name: string, branchIds: number[]) {
    if (!branchIds.length) return [];

    try {
      const searchResult = await this.meiliClient
        .index('products')
        .search(name, {
          filter: `branches_with_stock IN [${branchIds.join(', ')}]`,
          limit: 100,
        });

      const hits = searchResult.hits;
      if (!hits || hits.length === 0) return [];

      const productIds = hits.map((hit) => hit.id);

      const inventoryItems = await this.inventoryRepository.find({
        where: {
          id_branch: In(branchIds),
          id_product: In(productIds),
        },
        relations: {
          product: true,
          batches: true,
        },
      });

      const inventoryMap = new Map(
        inventoryItems.map((item) => [item.id_product, item]),
      );

      const formattedResults = hits
        .map((hit) => {
          const inv = inventoryMap.get(hit.id);
          if (!inv) return null;

          // Sumar únicamente las piezas vivas de los lotes
          const totalQuantity = (inv.batches ?? []).reduce(
            (acc, batch) =>
              batch.remaining_quantity > 0
                ? acc + Number(batch.remaining_quantity)
                : acc,
            0,
          );

          return {
            id_inventory: inv.id_inventory,
            id_product: hit.id,
            sku: inv.sku ?? null,
            name: inv.product?.name,
            brand: inv.product?.brand,
            location: inv.ubication ?? '',
            quantity: totalQuantity,
            minimum_stock: Number(inv.minimum_stock),
            price: Number(inv.sale_price),
            id_branch: inv.id_branch,
            image: inv.product?.image
              ? `${this.configService.get<string>('ASSETS_PATH')}/imageProducts/${encodeURIComponent(inv.product.image)}`
              : null,
          };
        })
        .filter(Boolean);

      return formattedResults;
    } catch (error: any) {
      console.warn('[Meilisearch / Inventory] Error searching:', error.message);
      return [];
    }
  }

  // Cuenta cuántos productos distintos tienen al menos 1 unidad disponible en lotes
  async inventory(id_branch: number): Promise<number> {
    const result = await this.inventoryRepository
      .createQueryBuilder('inventory')
      .innerJoin('inventory.batches', 'batch', 'batch.remaining_quantity > 0')
      .where('inventory.id_branch = :id_branch', { id_branch })
      .andWhere('inventory.active = :active', { active: true })
      .select('COUNT(DISTINCT inventory.id_inventory)', 'count')
      .getRawOne<{ count: string }>();

    return Number(result?.count ?? 0);
  }

  // Cuenta productos cuya suma de lotes activos es menor a su minimum_stock
  async countLowStockProducts(id_branch: number): Promise<number> {
    const result = await this.inventoryRepository
      .createQueryBuilder('inventory')
      .leftJoin('inventory.batches', 'batch', 'batch.remaining_quantity > 0')
      .where('inventory.id_branch = :id_branch', { id_branch })
      .andWhere('inventory.active = :active', { active: true })
      .groupBy('inventory.id_inventory')
      .having(
        'COALESCE(SUM(batch.remaining_quantity), 0) < inventory.minimum_stock',
      )
      .getRawMany();

    return result.length;
  }

  async product(id_product: number, id_branch?: number) {
    const inv = await this.inventoryRepository.findOne({
      where: id_branch ? { id_product, id_branch } : { id_product },
      relations: {
        product: true,
        batches: true,
      },
    });

    if (!inv) return null;

    const totalQuantity = (inv.batches ?? []).reduce(
      (acc, batch) =>
        batch.remaining_quantity > 0
          ? acc + Number(batch.remaining_quantity)
          : acc,
      0,
    );

    return {
      ...inv,
      quantity: totalQuantity,
    };
  }

  async registerEntry(dto: CreateInventoryEntryDto, branchId: number) {
    if (!Number.isInteger(branchId) || branchId <= 0) {
      throw new BadRequestException(
        'El ID de sucursal (branchId) es inválido.',
      );
    }

    const normalizedUbication = dto.ubication?.trim() || null;

    const savedBatch = await this.dataSource.transaction(async (manager) => {
      // 1. Verificar que el producto exista en el catálogo global
      const product = await manager.findOne(Product, {
        where: { id_product: dto.productId },
      });

      if (!product) {
        throw new NotFoundException(
          `El producto con ID ${dto.productId} no existe.`,
        );
      }

      // 2. Resolver proveedor (opcional)
      let resolvedSupplierId: number | null = dto.supplierId ?? null;

      if (dto.newSupplier) {
        const createdSupplier = manager.create(Supplier, {
          name: dto.newSupplier.name.trim(),
          phone: dto.newSupplier.phone.trim(),
          address: dto.newSupplier.address.trim(),
          email: dto.newSupplier.email.trim(),
          active: dto.newSupplier.active ?? true,
        });
        const savedSupplier = await manager.save(Supplier, createdSupplier);
        resolvedSupplierId = savedSupplier.id_supplier;
      } else if (resolvedSupplierId) {
        const existingSupplier = await manager.findOne(Supplier, {
          where: { id_supplier: resolvedSupplierId },
        });
        if (!existingSupplier) {
          throw new BadRequestException('El proveedor seleccionado no existe.');
        }
      }

      // 3. Buscar o crear el contenedor del producto en esta sucursal (con lock para evitar duplicados concurrentes)
      let inventoryItem = await manager.findOne(Inventory, {
        where: {
          id_branch: branchId,
          id_product: dto.productId,
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (inventoryItem) {
        inventoryItem.active = true;

        if (dto.salePrice !== undefined && dto.salePrice !== null) {
          inventoryItem.sale_price = dto.salePrice;
        }
        if (dto.minimum_stock !== undefined) {
          inventoryItem.minimum_stock = dto.minimum_stock;
        }
        if (dto.ubication !== undefined) {
          inventoryItem.ubication = normalizedUbication;
        }
      } else {
        inventoryItem = manager.create(Inventory, {
          id_branch: branchId,
          id_product: dto.productId,
          sale_price: dto.salePrice ?? 0,
          minimum_stock: dto.minimum_stock ?? 0,
          ubication: normalizedUbication,
          active: true,
        });
      }

      const savedInventory = await manager.save(Inventory, inventoryItem);

      // 4. Crear el lote físico en inventory_batches enlazado a id_inventory
      const newBatch = manager.create(InventoryBatch, {
        id_inventory: savedInventory.id_inventory,
        id_supplier: resolvedSupplierId,
        ubication: normalizedUbication,
        initial_quantity: dto.quantity,
        remaining_quantity: dto.quantity,
        unit_cost: dto.purchaseCost,
      });

      return await manager.save(InventoryBatch, newBatch);
    });

    // 5. Sincronizar sucursales con stock activo en Meilisearch
    await this.syncProductBranchesInMeili(dto.productId);

    return savedBatch;
  }

  private async syncProductBranchesInMeili(productId: number) {
    try {
      const rows = await this.inventoryRepository
        .createQueryBuilder('inventory')
        .innerJoin('inventory.batches', 'batch', 'batch.remaining_quantity > 0')
        .where('inventory.id_product = :productId', { productId })
        .andWhere('inventory.active = :active', { active: true })
        .select('DISTINCT inventory.id_branch', 'id_branch')
        .getRawMany<{ id_branch: number }>();

      const branchesWithStock = rows.map((r) => Number(r.id_branch));

      await this.meiliClient.index('products').updateDocuments([
        {
          id: productId,
          branches_with_stock: branchesWithStock,
        },
      ]);
    } catch (error: any) {
      console.warn(
        '[Meilisearch / Inventory] No se pudo sincronizar branches_with_stock:',
        error.message,
      );
    }
  }
}
//IO
