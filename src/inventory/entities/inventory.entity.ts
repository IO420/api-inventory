import { Branch } from '@/branches/entities/branch.entity';
import { InventoryBatch } from '@/inventory-batch/entities/inventory-batch.entity';
import { Product } from '@/products/entities/product.entity';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
  UpdateDateColumn,
} from 'typeorm';

@Entity('inventory')
export class Inventory {
  @PrimaryGeneratedColumn({ name: 'id_inventory' })
  id_inventory: number;

  @Column({ type: 'int' })
  id_branch: number;

  @Column({ type: 'int' })
  id_product: number;

  @Column({ type: 'varchar', length: 100, nullable: true })
  sku: string | null;

  @Column({ type: 'int', default: 0 })
  minimum_stock: number;

  @Column({ name: 'sale_price', type: 'int', default: 0 })
  sale_price: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  ubication: string | null;

  @Column({ type: 'boolean', default: true })
  active: boolean;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;

  @ManyToOne(() => Branch, { onDelete: 'RESTRICT', onUpdate: 'CASCADE' })
  @JoinColumn({
    name: 'id_branch',
    foreignKeyConstraintName: 'fk_inventory_branch',
  })
  branch: Branch;

  @ManyToOne(() => Product, { onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({
    name: 'id_product',
    foreignKeyConstraintName: 'fk_inventory_product',
  })
  product: Product;

  @OneToMany(() => InventoryBatch, (batch) => batch.inventory)
  batches: InventoryBatch[];
}
