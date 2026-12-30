import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { catalogRead, catalogWrite, requireCategory, requireRestaurant, scopedCategory } from './internal/catalog-rules';
import { paginated } from '../../common/http/pagination.dto';
import { CatalogListQueryDto } from './dto/catalog-query.dto';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { ListCategoriesDto } from './dto/list-categories.dto';

const publicCategorySelect = { cat_id: true, cat_name: true, cat_description: true, cat_display_order: true } satisfies Prisma.categorySelect;
const adminCategorySelect = { ...publicCategorySelect, res_id: true } satisfies Prisma.categorySelect;

@Injectable()
export class CategoryService {
  constructor(protected readonly prisma: PrismaService) {}

  create(restaurantId: number, dto: CreateCategoryDto) {
    return catalogWrite(this.prisma, async db => {
      await requireRestaurant(db, restaurantId);
      return db.category.create({ data: {
        res_id: restaurantId, cat_name: dto.cat_name, cat_description: dto.cat_description,
        cat_display_order: dto.cat_display_order, cat_mdel: 0,
      }, select: adminCategorySelect });
    });
  }

  list(restaurantId: number, query: ListCategoriesDto) {
    return catalogRead(this.prisma, async db => {
      await requireRestaurant(db, restaurantId);
      const direction = query.sortOrder;
      const primary: Prisma.categoryOrderByWithRelationInput = query.sortBy === 'cat_display_order'
        ? { cat_display_order: { sort: direction, nulls: 'last' } } : { [query.sortBy]: direction };
      return this.listIn(db, restaurantId, query, adminCategorySelect, [primary,
        ...(query.sortBy === 'cat_id' ? [] : [{ cat_id: 'asc' as const }])]);
    });
  }

  menuList(db: Prisma.TransactionClient, restaurantId: number, query: CatalogListQueryDto) {
    return this.listIn(db, restaurantId, query, publicCategorySelect,
      [{ cat_display_order: { sort: 'asc', nulls: 'last' } }, { cat_id: 'asc' }]);
  }

  private async listIn<S extends Prisma.categorySelect>(db: Prisma.TransactionClient, restaurantId: number,
    query: CatalogListQueryDto, select: S, orderBy: Prisma.categoryOrderByWithRelationInput[]) {
    const where: Prisma.categoryWhereInput = { ...scopedCategory(restaurantId),
      ...(query.name ? { cat_name: { contains: query.name, mode: 'insensitive' } } : {}) };
    const [data, total] = await Promise.all([
      db.category.findMany({ where, select, orderBy, skip: (query.page - 1) * query.limit, take: query.limit }),
      db.category.count({ where }),
    ]);
    return paginated(data, total, query.page, query.limit);
  }

  private async findIn(db: Prisma.TransactionClient, restaurantId: number, categoryId: number) {
    const row = await db.category.findFirst({ where: { ...scopedCategory(restaurantId), cat_id: categoryId }, select: adminCategorySelect });
    if (!row) throw new NotFoundException('Categoría no disponible');
    return row;
  }

  findOne(restaurantId: number, categoryId: number) {
    return catalogRead(this.prisma, db => this.findIn(db, restaurantId, categoryId));
  }

  private async checkHistory(db: Prisma.TransactionClient, restaurantId: number, categoryId: number) {
    const sold = await db.category.findFirst({
      where: { ...scopedCategory(restaurantId), cat_id: categoryId,
        product: { some: { order_detail: { some: {} } } } },
      select: { cat_id: true },
    });
    if (sold) throw new ConflictException('Esta categoría posee pedidos asociados. Para modificar su nombre o eliminarla, comuníquese con soporte.');
  }

  update(restaurantId: number, categoryId: number, dto: UpdateCategoryDto) {
    return catalogWrite(this.prisma, async db => {
      await requireCategory(db, restaurantId, categoryId);
      if (dto.cat_name !== undefined && dto.cat_name !== (await this.findIn(db, restaurantId, categoryId)).cat_name) {
        await this.checkHistory(db, restaurantId, categoryId);
      }
      const data = { cat_name: dto.cat_name, cat_description: dto.cat_description, cat_display_order: dto.cat_display_order };
      if (Object.values(data).every(v => v === undefined)) throw new BadRequestException('No hay campos para actualizar');
      const changed = await db.category.updateMany({ where: { ...scopedCategory(restaurantId), cat_id: categoryId }, data });
      if (changed.count !== 1) throw new ConflictException('La categoría cambió durante la operación');
      return this.findIn(db, restaurantId, categoryId);
    });
  }

  remove(restaurantId: number, categoryId: number) {
    return catalogWrite(this.prisma, async db => {
      await requireCategory(db, restaurantId, categoryId);
      await this.checkHistory(db, restaurantId, categoryId);
      const changed = await db.category.updateMany({
        where: { ...scopedCategory(restaurantId), cat_id: categoryId, product: { none: { pro_mdel: 0 } } },
        data: { cat_mdel: 9 },
      });
      if (changed.count !== 1) throw new ConflictException('La categoría tiene productos activos o cambió durante la operación');
    });
  }
}
