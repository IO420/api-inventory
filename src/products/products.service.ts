import {
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import MeiliSearch from 'meilisearch';

import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { Product } from './entities/product.entity';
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
      await index.updateSearchableAttributes(['name', 'brand']);
      await index.updateFilterableAttributes(['branches_with_stock']);

      console.log('[ProductsService] Successful connection with Meilisearch');
    } catch (error) {
      console.warn('[ProductsService] warning: cant connect with meiliSearch.');
    }
  }

  findAll() {
    return this.productRepository.find();
  }

  findOneByBarcode(barcode: string): Promise<Product | null> {
    return this.productRepository.findOne({ where: { barcode } });
  }

  findOneById(id_product: number): Promise<Product | null> {
    return this.productRepository.findOne({ where: { id_product } });
  }

  findOneByNameAndBrand(name: string, brand: string): Promise<Product | null> {
    return this.productRepository.findOne({ where: { name, brand } });
  }

  async create(createProductDto: CreateProductDto) {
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

    const created = this.productRepository.create({
      ...createProductDto,
      name: createProductDto.name.trim(),
      brand: createProductDto.brand.trim(),
      barcode: normalizedBarcode,
    });

    const savedProduct = await this.productRepository.save(created);

    try {
      await this.meiliClient.index('products').addDocuments([
        {
          id: savedProduct.id_product,
          name: savedProduct.name,
          brand: savedProduct.brand,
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
      return searchResult.hits;
    } catch (error) {
      console.warn('[Meilisearch] Error in search.');
      return [];
    }
  }

  async update(id: number, updateProductDto: UpdateProductDto) {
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

      updateProductDto.barcode = normalizedBarcode as any;
    }

    await this.productRepository.update(id, updateProductDto);
    const updatedProduct = await this.findOneById(id);

    if (updatedProduct) {
      try {
        await this.meiliClient.index('products').updateDocuments([
          {
            id: updatedProduct.id_product,
            name: updatedProduct.name,
            brand: updatedProduct.brand,
          },
        ]);
      } catch (error) {
        console.warn('[Meilisearch] cant update.');
      }
    }

    return updatedProduct;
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
