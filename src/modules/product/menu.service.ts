import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { resolveMenuContext } from '../../common/database/menu-context';
import { catalogRead } from '../category/internal/catalog-rules';
import { CategoryService } from '../category/category.service';
import { ProductService } from './product.service';
import { MenuQueryDto } from './dto/menu-query.dto';

@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService, private readonly categories: CategoryService,
    private readonly products: ProductService) {}

  listCategories(token: string, query: MenuQueryDto) {
    return catalogRead(this.prisma, async db => {
      const restaurantId = await resolveMenuContext(db, token);
      return this.categories.menuList(db, restaurantId, query);
    });
  }

  listProducts(token: string, categoryId: number, query: MenuQueryDto) {
    return catalogRead(this.prisma, async db => {
      const restaurantId = await resolveMenuContext(db, token);
      return this.products.menuList(db, restaurantId, categoryId, query);
    });
  }

  findProduct(token: string, productId: number) {
    return catalogRead(this.prisma, async db => {
      const restaurantId = await resolveMenuContext(db, token);
      return this.products.findIn(db, restaurantId, productId);
    });
  }
}
