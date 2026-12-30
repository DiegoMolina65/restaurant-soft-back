import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { QrTokenParamsDto } from '../dining-table/dto/table-params.dto';
import { NoCatalogQueryDto } from '../category/dto/catalog-query.dto';
import { MenuCategoryParamsDto, MenuProductParamsDto } from './dto/menu-params.dto';
import { MenuQueryDto } from './dto/menu-query.dto';
import { MenuService } from './menu.service';

@Controller('tables/qr/:token/menu')
export class MenuController {
  constructor(private readonly menu: MenuService) {}

  @Get('categories')
  @Header('Cache-Control', 'no-store')
  listCategories(@Param() p: QrTokenParamsDto, @Query() query: MenuQueryDto) {
    return this.menu.listCategories(p.token, query);
  }

  @Get('categories/:categoryId/products')
  @Header('Cache-Control', 'no-store')
  listProducts(@Param() p: MenuCategoryParamsDto, @Query() query: MenuQueryDto) {
    return this.menu.listProducts(p.token, p.categoryId, query);
  }

  @Get('products/:productId')
  @Header('Cache-Control', 'no-store')
  findProduct(@Param() p: MenuProductParamsDto, @Query() _query: NoCatalogQueryDto) {
    return this.menu.findProduct(p.token, p.productId);
  }
}
