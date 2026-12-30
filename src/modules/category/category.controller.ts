import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { RestaurantIdParamsDto } from '../../common/http/id-params.dto';
import { RestaurantCategoryParamsDto } from './dto/category-params.dto';
import { NoCatalogQueryDto } from './dto/catalog-query.dto';
import { CategoryService } from './category.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { ListCategoriesDto } from './dto/list-categories.dto';

@Controller('restaurants/:restaurantId/categories')
export class CategoryController {
  constructor(private readonly categories: CategoryService) {}

  @Post()
  create(@Param() p: RestaurantIdParamsDto, @Body() dto: CreateCategoryDto, @Query() _query: NoCatalogQueryDto) {
    return this.categories.create(p.restaurantId, dto);
  }

  @Get()
  list(@Param() p: RestaurantIdParamsDto, @Query() query: ListCategoriesDto) {
    return this.categories.list(p.restaurantId, query);
  }

  @Get(':categoryId')
  findOne(@Param() p: RestaurantCategoryParamsDto, @Query() _query: NoCatalogQueryDto) { return this.categories.findOne(p.restaurantId, p.categoryId); }

  @Patch(':categoryId')
  update(@Param() p: RestaurantCategoryParamsDto, @Body() dto: UpdateCategoryDto, @Query() _query: NoCatalogQueryDto) {
    return this.categories.update(p.restaurantId, p.categoryId, dto);
  }

  @Delete(':categoryId')
  @HttpCode(204)
  remove(@Param() p: RestaurantCategoryParamsDto, @Query() _query: NoCatalogQueryDto) { return this.categories.remove(p.restaurantId, p.categoryId); }
}
