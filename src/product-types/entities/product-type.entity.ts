import { Product } from '@/products/entities/product.entity';
import { Entity, PrimaryGeneratedColumn, Column, ManyToMany } from 'typeorm';

@Entity('product_types')
export class ProductType {
  @PrimaryGeneratedColumn()
  id_product_type: number;

  @Column({ type: 'varchar', unique: true })
  name: string;

  @ManyToMany(() => Product, (product) => product.productTypes)
  products: Product[];
}
