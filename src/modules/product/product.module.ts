import { Module } from '@nestjs/common';
import { ProductController } from './product.controller';
import { ProductService } from './product.service';
import { CategoryModule } from '../category/category.module';
import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';

@Module({
  imports: [CategoryModule],
  controllers: [ProductController, MenuController],
  providers: [ProductService, MenuService],
  exports: [ProductService],
})
export class ProductModule {}
