import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ProductsModule } from './products/products.module';
import { ProductTypesModule } from './product-types/product-types.module';
import { UnitsModule } from './units/units.module';
import { OperationsModule } from './operations/operations.module';
import { InventoryModule } from './inventory/inventory.module';
import { BranchesModule } from './branches/branches.module';
import { join, resolve } from 'path';
import { ServeStaticModule } from '@nestjs/serve-static';
import { InventoryBatchModule } from './inventory-batch/inventory-batch.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { OrganizationsModule } from './organizations/organizations.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ServeStaticModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const customPath = configService.get<string>('IMAGES_STORAGE_PATH');
        const rootPath = customPath
          ? resolve(customPath)
          : join(process.cwd(), 'imageProducts');

        return [
          {
            rootPath,
            serveRoot: '/imageProducts',
          },
        ];
      },
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (
        configService: ConfigService,
      ): Promise<TypeOrmModuleOptions> => {
        console.log('[AppModule] Configurando conexión a base de datos');
        console.log(
          `[AppModule] Timezone: ${configService.get('DB_TIMEZONE') || '+00:00'}`,
        );
        console.log(
          `[AppModule] Hora actual del sistema: ${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}`,
        );

        return {
          type: 'mariadb',
          host: configService.get<string>('api_db_host'),
          port: configService.get<number>('api_db_port'),
          username: configService.get<string>('api_db_username'),
          password: configService.get<string>('api_db_password'),
          database: configService.get<string>('api_db_database'),
          synchronize: true,
          dropSchema: false,
          autoLoadEntities: true,
          timezone: '+00:00',
        };
      },
    }),
    ProductsModule,
    ProductTypesModule,
    UnitsModule,
    OperationsModule,
    InventoryModule,
    BranchesModule,
    InventoryBatchModule,
    SuppliersModule,
    OrganizationsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
