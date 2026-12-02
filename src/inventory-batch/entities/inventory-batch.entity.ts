import { Inventory } from '@/inventory/entities/inventory.entity';
import { Supplier } from '@/suppliers/entities/supplier.entity';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
  CreateDateColumn,
} from 'typeorm';
// Ajusta las rutas a tus entidades Supplier y PurchaseDetail según tu proyecto:
// import { PurchaseDetail } from '@/purchases/entities/purchase-detail.entity';

@Entity('inventory_batches')
export class InventoryBatch {
  @PrimaryGeneratedColumn({ name: 'id_batch' })
  id_batch: number;

  @Column({ type: 'int' })
  id_inventory: number;

  @Column({ type: 'int', nullable: true })
  id_purchase_detail: number | null;

  @Column({ type: 'int', nullable: true })
  id_supplier: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  ubication: string | null;

  @Column({ type: 'int' })
  initial_quantity: number;

  @Column({ type: 'int' })
  remaining_quantity: number;

  @Column({ type: 'int' })
  unit_cost: number;

  @CreateDateColumn({ name: 'received_at', type: 'datetime' })
  received_at: Date;

  @ManyToOne(() => Inventory, (inventory) => inventory.batches, {
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  })
  @JoinColumn({
    name: 'id_inventory',
    foreignKeyConstraintName: 'fk_batch_inventory',
  })
  inventory: Inventory;

  @ManyToOne(() => Supplier, {
    nullable: true,
    onDelete: 'SET NULL',
    onUpdate: 'CASCADE',
  })
  @JoinColumn({
    name: 'id_supplier',
    foreignKeyConstraintName: 'fk_batch_supplier',
  })
  supplier: Supplier | null;

  // @ManyToOne(() => PurchaseDetail, { nullable: true, onDelete: 'SET NULL' })
  // @JoinColumn({
  //   name: 'id_purchase_detail',
  //   foreignKeyConstraintName: 'fk_batch_purchase_detail',
  // })
  // purchaseDetail: PurchaseDetail | null;
}