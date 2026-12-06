import { ProductType } from '@/product-types/entities/product-type.entity';
import { Unit } from '@/units/entities/unit.entity';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  ManyToMany,
  JoinColumn,
  JoinTable,
} from 'typeorm';

@Entity('products')
export class Product {
  @PrimaryGeneratedColumn()
  id_product: number;

  @Column({ name: 'id_unit', type: 'int', nullable: false })
  id_unit: number;

  @Column({ type: 'varchar', length: 600, nullable: false })
  name: string;

  @Column({ type: 'varchar', length: 100, unique: true, nullable: true })
  barcode: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  image: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  brand: string | null;

  @Column({ type: 'boolean', default: true })
  active: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;

  @ManyToMany(() => ProductType, (productType) => productType.products, {
    cascade: ['insert'],
  })
  @JoinTable({
    name: 'product_product_types',
    joinColumn: {
      name: 'id_product',
      referencedColumnName: 'id_product',
      foreignKeyConstraintName: 'fk_ppt_product',
    },
    inverseJoinColumn: {
      name: 'id_product_type',
      referencedColumnName: 'id_product_type',
      foreignKeyConstraintName: 'fk_ppt_product_type',
    },
  })
  productTypes: ProductType[];

  @ManyToOne(() => Unit, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_unit', foreignKeyConstraintName: 'fk_product_unit' })
  unit: Unit;
}
