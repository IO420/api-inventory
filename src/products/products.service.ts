import {
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import MeiliSearch from 'meilisearch';

import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { Product } from './entities/product.entity';
import { ProductType } from '@/product-types/entities/product-type.entity';
import * as fs from 'fs/promises';
import { join, resolve } from 'path';
import sharp from 'sharp';

@Injectable()
export class ProductsService implements OnModuleInit {
  private meiliClient: MeiliSearch;

  private getImagesDir(): string {
    const customPath = this.configService.get<string>('IMAGES_STORAGE_PATH');
    return customPath
      ? resolve(customPath)
      : join(process.cwd(), 'imageProducts');
  }

  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(ProductType)
    private readonly productTypeRepository: Repository<ProductType>,
    private readonly configService: ConfigService,
  ) {
    const meiliHost = this.configService.getOrThrow<string>('MEILISEARCH_HOST');
    const meiliKey = this.configService.getOrThrow<string>('MEILISEARCH_KEY');

    this.meiliClient = new MeiliSearch({
      host: meiliHost,
      apiKey: meiliKey,
    });
  }

  async onModuleInit() {
    try {
      const index = this.meiliClient.index('products');
      await index.updateSearchableAttributes([
        'name',
        'brand',
        'product_types',
      ]);
      await index.updateFilterableAttributes(['branches_with_stock']);

      console.log('[ProductsService] Successful connection with Meilisearch');
    } catch (error) {
      console.warn('[ProductsService] warning: cant connect with meiliSearch.');
    }
  }

  private async resolveProductTypes(
    rawTypes?: Array<
      number | string | { id_product_type?: number; name?: string }
    >,
  ): Promise<ProductType[]> {
    if (!rawTypes || rawTypes.length === 0) return [];

    const resolved: ProductType[] = [];

    for (const item of rawTypes) {
      if (typeof item === 'number') {
        const found = await this.productTypeRepository.findOne({
          where: { id_product_type: item },
        });
        if (found) resolved.push(found);
      } else if (typeof item === 'string') {
        const cleanName = item.trim();
        if (!cleanName) continue;

        let found = await this.productTypeRepository.findOne({
          where: { name: cleanName },
        });
        if (!found) {
          found = await this.productTypeRepository.save(
            this.productTypeRepository.create({ name: cleanName }),
          );
        }
        resolved.push(found);
      } else if (item && typeof item === 'object') {
        if (item.id_product_type) {
          const found = await this.productTypeRepository.findOne({
            where: { id_product_type: item.id_product_type },
          });
          if (found) {
            resolved.push(found);
            continue;
          }
        }
        if (item.name?.trim()) {
          const cleanName = item.name.trim();
          let found = await this.productTypeRepository.findOne({
            where: { name: cleanName },
          });
          if (!found) {
            found = await this.productTypeRepository.save(
              this.productTypeRepository.create({ name: cleanName }),
            );
          }
          resolved.push(found);
        }
      }
    }

    return Array.from(
      new Map(resolved.map((pt) => [pt.id_product_type, pt])).values(),
    );
  }

  findAll() {
    return this.productRepository.find();
  }

  findOneByBarcode(barcode: string): Promise<Product | null> {
    return this.productRepository.findOne({
      where: { barcode },
      relations: { productTypes: true },
    });
  }

  findOneById(id_product: number): Promise<Product | null> {
    return this.productRepository.findOne({
      where: { id_product },
      relations: { productTypes: true },
    });
  }

  findOneByNameAndBrand(name: string, brand: string): Promise<Product | null> {
    return this.productRepository.findOne({ where: { name, brand } });
  }

  async create(createProductDto: CreateProductDto & { productTypes?: any[] }) {
    const normalizedBarcode = createProductDto.barcode?.trim() || null;

    if (normalizedBarcode) {
      const existingByBarcode = await this.findOneByBarcode(normalizedBarcode);

      if (existingByBarcode) {
        throw new ConflictException(
          `The product barcode "${normalizedBarcode}" already exists.`,
        );
      }
    }

    const existingByNameAndBrand = await this.findOneByNameAndBrand(
      createProductDto.name.trim(),
      createProductDto.brand.trim(),
    );

    if (existingByNameAndBrand) {
      throw new ConflictException(
        `The product with name "${createProductDto.name}" and brand "${createProductDto.brand}" already exists.`,
      );
    }

    const resolvedTypes = await this.resolveProductTypes(
      createProductDto.productTypes ??
        ((createProductDto as any).id_product_type
          ? [(createProductDto as any).id_product_type]
          : []),
    );

    const created = this.productRepository.create({
      ...createProductDto,
      name: createProductDto.name.trim(),
      brand: createProductDto.brand.trim(),
      barcode: normalizedBarcode,
      productTypes: resolvedTypes,
    });

    const savedProduct = await this.productRepository.save(created);

    try {
      await this.meiliClient.index('products').addDocuments([
        {
          id: savedProduct.id_product,
          name: savedProduct.name,
          brand: savedProduct.brand,
          product_types: savedProduct.productTypes.map((pt) => pt.name),
          branches_with_stock: [],
        },
      ]);
    } catch (error) {
      console.warn('[Meilisearch] cant create the product.');
    }

    return savedProduct;
  }

  async uploadProductImage(id: number, file: Express.Multer.File) {
    const product = await this.findOneById(id);

    if (!product) {
      throw new NotFoundException(`The product id: "${id}" doesnt exist.`);
    }

    const uploadDir = this.getImagesDir();
    await fs.mkdir(uploadDir, { recursive: true });

    const fileName = `prod-${id}-${Date.now()}.webp`;
    const outputPath = join(uploadDir, fileName);

    await sharp(file.buffer)
      .rotate()
      .resize(800, 800, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toFile(outputPath);

    if (product.image) {
      const oldPath = join(uploadDir, product.image);
      await fs.unlink(oldPath).catch(() => null);
    }

    await this.productRepository.update(id, { image: fileName });

    return {
      id_product: id,
      image: fileName,
    };
  }

async searchByName(name: string) {
    try {
      const searchResult = await this.meiliClient
        .index('products')
        .search(name, {
          limit: 20,
        });

      const hits = searchResult.hits;
      if (!hits || hits.length === 0) return [];

      const productIds = hits.map((hit) => hit.id);

      const products = await this.productRepository.find({
        where: {
          id_product: In(productIds),
        },
        relations: {
          productTypes: true,
        },
      });

      const productMap = new Map(
        products.map((prod) => [prod.id_product, prod]),
      );

      const assetsPath = this.configService.get<string>('ASSETS_PATH');

      return hits
        .map((hit) => {
          const product = productMap.get(hit.id);
          if (!product) return null;

          return {
            id_product: product.id_product,
            name: product.name,
            brand: product.brand,
            barcode: product.barcode,
            productTypes: product.productTypes ?? [],
            image: product.image
              ? `${assetsPath}/imageProducts/${encodeURIComponent(product.image)}`
              : null,
          };
        })
        .filter(Boolean);
    } catch (error) {
      console.warn('[Meilisearch] Error in search.');
      return [];
    }
  }

  async update(
    id: number,
    updateProductDto: UpdateProductDto & { productTypes?: any[] },
  ) {
    const found = await this.findOneById(id);

    if (!found) {
      throw new NotFoundException(`The product id: "${id}" doesnt exist.`);
    }

    if (updateProductDto.barcode !== undefined) {
      const normalizedBarcode = updateProductDto.barcode?.trim() || null;

      if (normalizedBarcode && normalizedBarcode !== found.barcode) {
        const existingByBarcode =
          await this.findOneByBarcode(normalizedBarcode);

        if (existingByBarcode) {
          throw new ConflictException(
            `The product barcode "${normalizedBarcode}" already exists.`,
          );
        }
      }

      found.barcode = normalizedBarcode;
    }

    if (updateProductDto.name !== undefined) {
      found.name = updateProductDto.name.trim();
    }

    if (updateProductDto.brand !== undefined) {
      found.brand = updateProductDto.brand?.trim() || null;
    }

    if (updateProductDto.description !== undefined) {
      found.description = updateProductDto.description;
    }

    if (updateProductDto.active !== undefined) {
      found.active = updateProductDto.active;
    }

    if (updateProductDto.id_unit !== undefined) {
      found.id_unit = updateProductDto.id_unit;
    }

    if (updateProductDto.productTypes !== undefined) {
      found.productTypes = await this.resolveProductTypes(
        updateProductDto.productTypes,
      );
    }

    const updatedProduct = await this.productRepository.save(found);

    try {
      await this.meiliClient.index('products').updateDocuments([
        {
          id: updatedProduct.id_product,
          name: updatedProduct.name,
          brand: updatedProduct.brand,
          product_types: updatedProduct.productTypes.map((pt) => pt.name),
        },
      ]);
    } catch (error) {
      console.warn('[Meilisearch] cant update.');
    }

    return updatedProduct;
  }

  async reindexAllProducts() {
    const allProducts = await this.productRepository.find({
      relations: { productTypes: true },
    });

    const docs = allProducts.map((p) => ({
      id: p.id_product,
      name: p.name,
      brand: p.brand,
      product_types: p.productTypes?.map((pt) => pt.name) ?? [],
    }));

    if (docs.length > 0) {
      await this.meiliClient
        .index('products')
        .updateDocuments(docs, { primaryKey: 'id' });
    }

    return { indexed: docs.length };
  }

  async deleteAllProducts() {
    try {
      const index = this.meiliClient.index('products');
      await index.deleteAllDocuments();
      console.log('[Meilisearch] cleaned.');
    } catch (error: any) {
      console.error('[Meilisearch] Error to delete:', error.message);
    }
  }
}
//IO
