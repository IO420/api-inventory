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
import { ProductType } from '@/product-types/entities/product-type.entity';
import { Supplier } from '@/suppliers/entities/supplier.entity';
import { CreateInventoryEntryDto } from './dto/create-inventory-entry.dto';
import { InventoryBatch } from '@/inventory-batch/entities/inventory-batch.entity';
import { UpdateProductDetailDto } from './dto/update-inventory-batches.dto';
import { ToggleInventoryByProductTypeDto } from './dto/toggle-inventory-dto';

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
          product: {
            productTypes: true,
          },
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

          const activeBatches = (inv.batches ?? []).filter(
            (batch) => Number(batch.remaining_quantity) > 0,
          );

          const totalQuantity = activeBatches.reduce(
            (acc, batch) => acc + Number(batch.remaining_quantity),
            0,
          );

          const batchLocations = Array.from(
            new Set(
              activeBatches
                .map((batch) => batch.ubication?.trim())
                .filter((loc): loc is string => Boolean(loc)),
            ),
          );

          const location =
            batchLocations.length > 0
              ? batchLocations.join(', ')
              : (inv.ubication ?? '');

          return {
            id_inventory: inv.id_inventory,
            id_product: hit.id,
            sku: inv.sku ?? null,
            name: inv.product?.name,
            brand: inv.product?.brand,
            productTypes: inv.product?.productTypes ?? [],
            location,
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

  async countLowStockProducts(id_branch: number): Promise<number> {
    const result = await this.inventoryRepository
      .createQueryBuilder('inventory')
      .innerJoin('inventory.batches', 'batch', 'batch.remaining_quantity > 0')
      .where('inventory.id_branch = :id_branch', { id_branch })
      .andWhere('inventory.active = :active', { active: true })
      .groupBy('inventory.id_inventory')
      .having(
        'COALESCE(SUM(batch.remaining_quantity), 0) <= inventory.minimum_stock',
      )
      .getRawMany();

    return result.length;
  }

  async getLowStockProducts(id_branch: number | number[]) {
    const branchIds = Array.isArray(id_branch)
      ? id_branch.map(Number)
      : [Number(id_branch)];

    if (!branchIds.length) return [];

    const lowStockRaw = await this.inventoryRepository
      .createQueryBuilder('inventory')
      .innerJoin('inventory.batches', 'batch', 'batch.remaining_quantity > 0')
      .where('inventory.id_branch IN (:...branchIds)', { branchIds })
      .andWhere('inventory.active = :active', { active: true })
      .select('inventory.id_inventory', 'id_inventory')
      .addSelect('COALESCE(SUM(batch.remaining_quantity), 0)', 'total_stock')
      .groupBy('inventory.id_inventory')
      .addGroupBy('inventory.minimum_stock')
      .having(
        'inventory.minimum_stock >= COALESCE(SUM(batch.remaining_quantity), 0)',
      )
      .getRawMany<{
        id_inventory: number;
        minimum_stock: number;
        total_stock: string;
      }>();

    if (!lowStockRaw.length) return [];

    const inventoryIds = lowStockRaw.map((row) => Number(row.id_inventory));
    const stockMap = new Map(
      lowStockRaw.map((row) => [
        Number(row.id_inventory),
        Number(row.total_stock),
      ]),
    );

    const inventories = await this.inventoryRepository.find({
      where: { id_inventory: In(inventoryIds) },
      relations: {
        product: {
          productTypes: true,
          unit: true,
        },
        batches: true,
      },
    });

    const assetsPath = this.configService.get<string>('ASSETS_PATH');

    return inventories.map((inv) => {
      const totalQuantity = stockMap.get(inv.id_inventory) ?? 0;

      const activeBatches = (inv.batches ?? []).filter(
        (batch) => Number(batch.remaining_quantity) > 0,
      );

      const batchLocations = Array.from(
        new Set(
          activeBatches
            .map((batch) => batch.ubication?.trim())
            .filter((loc): loc is string => Boolean(loc)),
        ),
      );

      const location =
        batchLocations.length > 0
          ? batchLocations.join(', ')
          : (inv.ubication ?? '');

      return {
        id_inventory: inv.id_inventory,
        id_product: inv.id_product,
        id_branch: inv.id_branch,
        sku: inv.sku ?? null,
        name: inv.product?.name ?? null,
        brand: inv.product?.brand ?? null,
        productTypes: inv.product?.productTypes ?? [],
        unit: inv.product?.unit ?? null,
        location,
        quantity: totalQuantity,
        minimum_stock: Number(inv.minimum_stock),
        price: Number(inv.sale_price),
        image: inv.product?.image
          ? `${assetsPath}/imageProducts/${encodeURIComponent(inv.product.image)}`
          : null,
      };
    });
  }

  async product(id_product: number, id_branch: number) {
    const inv = await this.inventoryRepository.findOne({
      where: id_branch ? { id_product, id_branch } : { id_product },
      relations: {
        branch: true,
        product: {
          productTypes: true,
          unit: true,
        },
        batches: {
          supplier: true,
        },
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

    const imageUrl = inv.product?.image
      ? `${this.configService.get<string>('ASSETS_PATH')}/imageProducts/${encodeURIComponent(inv.product.image)}`
      : null;

    return {
      ...inv,
      quantity: totalQuantity,
      product: inv.product
        ? {
            ...inv.product,
            image: imageUrl,
          }
        : null,
    };
  }

  async updateProductDetail(dto: UpdateProductDetailDto, branchId: number) {
    const updatedProduct = await this.dataSource.transaction(
      async (manager) => {
        const product = await manager.findOne(Product, {
          where: { id_product: dto.id_product },
          relations: { productTypes: true },
        });

        if (!product) {
          throw new NotFoundException(
            `El producto con ID ${dto.id_product} no existe.`,
          );
        }

        const inventory = await manager.findOne(Inventory, {
          where: {
            id_inventory: dto.id_inventory,
            id_product: dto.id_product,
            ...(branchId ? { id_branch: branchId } : {}),
          },
        });

        if (!inventory) {
          throw new NotFoundException(
            `El registro de inventario #${dto.id_inventory} no existe en esta sucursal.`,
          );
        }

        if (dto.name !== undefined) {
          const cleanName = dto.name.trim();
          if (!cleanName) {
            throw new BadRequestException(
              'El nombre del producto no puede estar vacío.',
            );
          }
          product.name = cleanName;
        }

        if (dto.brand !== undefined) {
          const cleanBrand = dto.brand?.trim() ?? '';
          product.brand = cleanBrand ? cleanBrand : null;
        }

        if (dto.productTypes !== undefined) {
          const resolvedTypes: ProductType[] = [];

          for (const rawItem of dto.productTypes) {
            const typeName = rawItem?.name?.trim();
            const typeId = rawItem?.id_product_type;

            if (typeId) {
              const byId = await manager.findOne(ProductType, {
                where: { id_product_type: typeId },
              });
              if (byId) {
                resolvedTypes.push(byId);
                continue;
              }
            }

            if (typeName) {
              let byName = await manager.findOne(ProductType, {
                where: { name: typeName },
              });
              if (!byName) {
                byName = await manager.save(
                  ProductType,
                  manager.create(ProductType, { name: typeName }),
                );
              }
              resolvedTypes.push(byName);
            }
          }

          // Evitar duplicados en la tabla pivote
          product.productTypes = Array.from(
            new Map(
              resolvedTypes.map((pt) => [pt.id_product_type, pt]),
            ).values(),
          );
        }

        const savedProd = await manager.save(Product, product);

        if (dto.sale_price !== undefined) {
          if (
            Number.isNaN(Number(dto.sale_price)) ||
            Number(dto.sale_price) < 0
          ) {
            throw new BadRequestException('El precio de venta es inválido.');
          }
          inventory.sale_price = Number(dto.sale_price);
        }

        if (dto.minimum_stock !== undefined) {
          if (
            Number.isNaN(Number(dto.minimum_stock)) ||
            Number(dto.minimum_stock) < 0
          ) {
            throw new BadRequestException('El stock mínimo es inválido.');
          }
          inventory.minimum_stock = Number(dto.minimum_stock);
        }

        if (dto.sale_price !== undefined || dto.minimum_stock !== undefined) {
          await manager.save(Inventory, inventory);
        }

        return savedProd;
      },
    );

    // Sincronizar cambios en Meilisearch
    try {
      await this.meiliClient.index('products').updateDocuments(
        [
          {
            id: updatedProduct.id_product,
            name: updatedProduct.name,
            brand: updatedProduct.brand,
            product_types:
              updatedProduct.productTypes?.map((pt) => pt.name) ?? [],
          },
        ],
        { primaryKey: 'id' },
      );
    } catch (error: any) {
      console.warn(
        '[Meilisearch / Inventory] No se pudo actualizar producto en Meilisearch:',
        error.message,
      );
    }

    return this.product(dto.id_product, branchId);
  }

  async registerEntry(dto: CreateInventoryEntryDto, branchId: number) {
    if (!Number.isInteger(branchId) || branchId <= 0) {
      throw new BadRequestException(
        'El ID de sucursal (branchId) es inválido.',
      );
    }

    const normalizedUbication = dto.ubication?.trim() || null;

    const savedBatch = await this.dataSource.transaction(async (manager) => {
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

      const product = await this.dataSource.manager.findOne(Product, {
        where: { id_product: productId },
        relations: { productTypes: true },
      });

      await this.meiliClient.index('products').updateDocuments(
        [
          {
            id: productId,
            ...(product && {
              name: product.name,
              brand: product.brand,
              product_types: product.productTypes?.map((pt) => pt.name) ?? [],
            }),
            branches_with_stock: branchesWithStock,
          },
        ],
        { primaryKey: 'id' },
      );
    } catch (error: any) {
      console.warn(
        '[Meilisearch / Inventory] No se pudo sincronizar branches_with_stock:',
        error.message,
      );
    }
  }

  async updateBatches(
    batches: {
      id_batch: number;
      unit_cost?: number;
      ubication?: string | null;
    }[],
    branchId: number,
  ) {
    if (!batches.length) return [];

    return this.dataSource.transaction(async (manager) => {
      const updatedBatches: InventoryBatch[] = [];

      for (const item of batches) {
        const batch = await manager.findOne(InventoryBatch, {
          where: {
            id_batch: item.id_batch,
            inventory: { id_branch: branchId },
          },
          relations: { inventory: true },
        });

        if (!batch) {
          throw new NotFoundException(
            `El lote #${item.id_batch} no existe o no pertenece a tu sucursal.`,
          );
        }

        if (item.unit_cost !== undefined) {
          batch.unit_cost = Number(item.unit_cost);
        }

        if (item.ubication !== undefined) {
          batch.ubication = item.ubication?.trim() || null;
        }

        const saved = await manager.save(InventoryBatch, batch);
        updatedBatches.push(saved);
      }

      return updatedBatches;
    });
  }

  async toggleStatusByProductType(
    dto: ToggleInventoryByProductTypeDto,
    branchId: number,
  ) {
    const { id_product_type, active } = dto;

    const result = await this.inventoryRepository
      .createQueryBuilder()
      .update(Inventory)
      .set({ active })
      .where('id_branch = :branchId', { branchId })
      .andWhere(
        `id_product IN (
          SELECT ppt.id_product
          FROM product_product_types ppt
          WHERE ppt.id_product_type = :productTypeId
        )`,
        { productTypeId: id_product_type },
      )
      .execute();

    return {
      message: `Se ${active ? 'activaron' : 'desactivaron'} ${result.affected ?? 0} productos en el inventario de esta sucursal.`,
      affected: result.affected ?? 0,
      id_branch: branchId,
      id_product_type,
      active,
    };
  }

  async getCatalog(branchId: number, categoryId?: number) {
    const query = this.inventoryRepository
      .createQueryBuilder('inventory')
      .innerJoinAndSelect('inventory.product', 'product')
      .leftJoinAndSelect(
        'product.productTypes',
        'productType',
        'productType.active = :categoryActive',
        { categoryActive: true },
      )
      .where('inventory.id_branch = :branchId', { branchId })
      .andWhere('inventory.active = true')
      .andWhere('product.active = true');

    if (categoryId !== undefined) {
      query.andWhere(
        `EXISTS (
        SELECT 1
        FROM product_product_types ppt
        INNER JOIN product_types pt
          ON pt.id_product_type = ppt.id_product_type
        WHERE ppt.id_product = product.id_product
          AND ppt.id_product_type = :categoryId
          AND pt.active = true
      )`,
        { categoryId },
      );
    }

    const inventories = await query
      .select([
        'inventory.id_inventory',
        'inventory.sale_price',
        'product.id_product',
        'product.name',
        'product.image',
        'productType.id_product_type',
        'productType.name',
        'productType.active',
      ])
      .orderBy('product.name', 'ASC')
      .getMany();

    const assetsPath = this.configService.get<string>('ASSETS_PATH');

    return inventories.map((inventory) => ({
      id_product: inventory.product.id_product,
      name: inventory.product.name,

      image: inventory.product.image
        ? `${assetsPath}/imageProducts/${encodeURIComponent(
            inventory.product.image,
          )}`
        : null,

      price: Number(inventory.sale_price),

      categories: (inventory.product.productTypes ?? [])
        .filter((type) => type.active !== false)
        .map((type) => ({
          id_product_type: type.id_product_type,
          name: type.name,
        })),
    }));
  }
}
//IO
