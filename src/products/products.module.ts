import { Module } from '@nestjs/common';
import { ProductsService } from './products.service';
import { ProductsController } from './products.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from './entities/product.entity';
import { ProductType } from '@/product-types/entities/product-type.entity';

@Module({
  imports:[TypeOrmModule.forFeature([Product,ProductType])],
  controllers: [ProductsController],
  providers: [ProductsService],
})
export class ProductsModule {}
