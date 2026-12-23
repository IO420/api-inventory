import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ProductType } from './entities/product-type.entity';
import { Repository } from 'typeorm';
import { CreateProductTypeDto } from './dto/create-product-type.dto';

@Injectable()
export class ProductTypesService {
  constructor(
    @InjectRepository(ProductType)
    private readonly productTypeRepository: Repository<ProductType>,
  ) {}

  findAll() {
    return this.productTypeRepository.find();
  }

  findOneByName(name: string) {
    return this.productTypeRepository.findOne({ where: { name } });
  }

  async create(productType: CreateProductTypeDto) {
    const found = await this.findOneByName(productType.name);

    if (found) {
      throw new ConflictException(
        `The product type name: "${productType.name}" already exist.`,
      );
    }

    const created = this.productTypeRepository.create(productType);
    return this.productTypeRepository.save(created);
  }

  async setActive(id: number, active: boolean) {
    const productType = await this.productTypeRepository.findOne({
      where: { id_product_type: id },
    });

    if (!productType) {
      throw new NotFoundException(`ProductType #${id} not found.`);
    }

    productType.active = active;
    return this.productTypeRepository.save(productType);
  }
}
//IO
