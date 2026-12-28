import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { IdParamsDto, RestaurantIdParamsDto } from '../../common/http/id-params.dto';
import { BranchService } from './branch.service';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { ListBranchesDto } from './dto/list-branches.dto';

@Controller()
export class BranchController {
  constructor(private readonly branches: BranchService) {}

  @Post('restaurants/:restaurantId/branches')
  create(@Param() params: RestaurantIdParamsDto, @Body() dto: CreateBranchDto) {
    return this.branches.create(params.restaurantId, dto);
  }

  @Get('branches')
  list(@Query() query: ListBranchesDto) { return this.branches.list(query); }

  @Get('restaurants/:restaurantId/branches')
  listForRestaurant(@Param() params: RestaurantIdParamsDto, @Query() query: ListBranchesDto) {
    return this.branches.listForRestaurant(params.restaurantId, query);
  }

  @Get('branches/:id')
  findOne(@Param() params: IdParamsDto) { return this.branches.findOne(params.id); }

  @Patch('branches/:id')
  update(@Param() params: IdParamsDto, @Body() dto: UpdateBranchDto) {
    return this.branches.update(params.id, dto);
  }

  @Delete('branches/:id')
  @HttpCode(204)
  remove(@Param() params: IdParamsDto) { return this.branches.remove(params.id); }
}
