import { Product } from '@/products/entities/product.entity';
import { Entity, PrimaryGeneratedColumn, Column, ManyToMany } from 'typeorm';

@Entity('product_types')
export class ProductType {
  @PrimaryGeneratedColumn()
  id_product_type: number;

  @Column({ type: 'varchar', unique: true })
  name: string;

  @Column({ type: 'boolean', default: true })
  active: boolean;

  @ManyToMany(() => Product, (product) => product.productTypes)
  products: Product[];
}
