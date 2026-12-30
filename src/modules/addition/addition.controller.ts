import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { RestaurantProductParamsDto } from '../product/dto/product-params.dto';
import { NoCatalogQueryDto } from '../category/dto/catalog-query.dto';
import { AdditionParamsDto, CreateAdditionDto, UpdateAdditionDto, ListAdditionsDto } from './dto/addition.dto';
import { AdditionService } from './addition.service';

@Controller('restaurants/:restaurantId/products/:productId/additions')
export class AdditionController {
  constructor(private readonly service: AdditionService) {}

  @Post()
  create(@Param() p: RestaurantProductParamsDto, @Body() body: CreateAdditionDto, @Query() _: NoCatalogQueryDto) {
    return this.service.create(p, body);
  }

  @Get()
  list(@Param() p: RestaurantProductParamsDto, @Query() query: ListAdditionsDto) {
    return this.service.list(p, query);
  }

  @Get(':additionId')
  detail(@Param() p: AdditionParamsDto, @Query() _: NoCatalogQueryDto) {
    return this.service.detail(p);
  }

  @Patch(':additionId')
  update(@Param() p: AdditionParamsDto, @Body() body: UpdateAdditionDto, @Query() _: NoCatalogQueryDto) {
    return this.service.update(p, body);
  }

  @Delete(':additionId')
  @HttpCode(204)
  remove(@Param() p: AdditionParamsDto, @Query() _: NoCatalogQueryDto) {
    return this.service.remove(p);
  }
}
