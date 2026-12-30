import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { RestaurantIdParamsDto } from '../../common/http/id-params.dto';
import { RestaurantCategoryParamsDto } from '../category/dto/category-params.dto';
import { RestaurantProductParamsDto } from './dto/product-params.dto';
import { NoCatalogQueryDto } from '../category/dto/catalog-query.dto';
import { ProductService } from './product.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ListProductsDto } from './dto/list-products.dto';

@Controller('restaurants/:restaurantId')
export class ProductController {
  constructor(private readonly products: ProductService) {}

  @Post('categories/:categoryId/products')
  create(@Param() p: RestaurantCategoryParamsDto, @Body() dto: CreateProductDto, @Query() _query: NoCatalogQueryDto) {
    return this.products.create(p.restaurantId, p.categoryId, dto);
  }

  @Get('products')
  list(@Param() p: RestaurantIdParamsDto, @Query() query: ListProductsDto) { return this.products.list(p.restaurantId, query); }

  @Get('products/:productId')
  findOne(@Param() p: RestaurantProductParamsDto, @Query() _query: NoCatalogQueryDto) { return this.products.findOne(p.restaurantId, p.productId); }

  @Patch('products/:productId')
  update(@Param() p: RestaurantProductParamsDto, @Body() dto: UpdateProductDto, @Query() _query: NoCatalogQueryDto) {
    return this.products.update(p.restaurantId, p.productId, dto);
  }

  @Delete('products/:productId')
  @HttpCode(204)
  remove(@Param() p: RestaurantProductParamsDto, @Query() _query: NoCatalogQueryDto) { return this.products.remove(p.restaurantId, p.productId); }
}
