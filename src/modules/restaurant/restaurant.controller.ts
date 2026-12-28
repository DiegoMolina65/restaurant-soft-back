import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { IdParamsDto } from '../../common/http/id-params.dto';
import { RestaurantService } from './restaurant.service';
import { CreateRestaurantDto } from './dto/create-restaurant.dto';
import { UpdateRestaurantDto } from './dto/update-restaurant.dto';
import { ListRestaurantsDto } from './dto/list-restaurants.dto';

@Controller('restaurants')
export class RestaurantController {
  constructor(private readonly restaurants: RestaurantService) {}

  @Post()
  create(@Body() dto: CreateRestaurantDto) { return this.restaurants.create(dto); }

  @Get()
  list(@Query() query: ListRestaurantsDto) { return this.restaurants.list(query); }

  @Get(':id')
  findOne(@Param() params: IdParamsDto) { return this.restaurants.findOne(params.id); }

  @Patch(':id')
  update(@Param() params: IdParamsDto, @Body() dto: UpdateRestaurantDto) {
    return this.restaurants.update(params.id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param() params: IdParamsDto) { return this.restaurants.remove(params.id); }
}
