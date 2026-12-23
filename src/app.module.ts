import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import appConfig from './config/app.config';
import { DatabaseModule } from './database/database.module';
import { RestaurantModule } from './modules/restaurant/restaurant.module';
import { BranchModule } from './modules/branch/branch.module';
import { DiningTableModule } from './modules/dining-table/dining-table.module';
import { TableAccountModule } from './modules/table-account/table-account.module';
import { CategoryModule } from './modules/category/category.module';
import { ProductModule } from './modules/product/product.module';
import { AdditionModule } from './modules/addition/addition.module';
import { CustomerOrderModule } from './modules/customer-order/customer-order.module';
import { KitchenModule } from './modules/kitchen/kitchen.module';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig],
    }),
    DatabaseModule,
    RestaurantModule,
    BranchModule,
    DiningTableModule,
    TableAccountModule,
    CategoryModule,
    ProductModule,
    AdditionModule,
    CustomerOrderModule,
    KitchenModule,
    HealthModule,
  ],
})
export class AppModule {}
