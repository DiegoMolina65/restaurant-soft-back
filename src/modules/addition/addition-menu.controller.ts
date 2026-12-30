import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { MenuProductParamsDto } from '../product/dto/menu-params.dto';
import { AdditionQueryDto } from './dto/addition.dto';
import { AdditionMenuService } from './addition-menu.service';

@Controller('tables/qr/:token/menu/products/:productId/additions')
export class AdditionMenuController {
  constructor(private readonly menu: AdditionMenuService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param() p: MenuProductParamsDto, @Query() query: AdditionQueryDto) {
    return this.menu.list(p.token, p.productId, query);
  }
}
