import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { catalogRead, catalogWrite, holdCategories, requireCategory, requireRestaurant, scopedCategory } from '../category/internal/catalog-rules';
import { paginated } from '../../common/http/pagination.dto';
import { MenuQueryDto } from './dto/menu-query.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ListProductsDto } from './dto/list-products.dto';

const scopedProduct = (restaurantId: number) => ({ pro_mdel: 0, category: scopedCategory(restaurantId) }) satisfies Prisma.productWhereInput;

const publicListSelect = { pro_id: true, cat_id: true, pro_name: true, pro_short_description: true,
  pro_image: true, pro_price: true } satisfies Prisma.productSelect;
const productDetailSelect = { ...publicListSelect, pro_long_description: true,
  pro_preparation_time: true, pro_servings: true } satisfies Prisma.productSelect;

function formatPrice<T extends { pro_price: Prisma.Decimal }>(row: T) {
  return { ...row, pro_price: row.pro_price.toFixed(2) };
}

@Injectable()
export class ProductService {
  constructor(protected readonly prisma: PrismaService) {}

  create(restaurantId: number, categoryId: number, dto: CreateProductDto) {
    return catalogWrite(this.prisma, async db => {
      await requireCategory(db, restaurantId, categoryId);
      await holdCategories(db, restaurantId, [categoryId]);
      const row = await db.product.create({ data: {
        cat_id: categoryId, pro_name: dto.pro_name, pro_short_description: dto.pro_short_description,
        pro_long_description: dto.pro_long_description, pro_image: dto.pro_image,
        pro_price: new Prisma.Decimal(dto.pro_price), pro_preparation_time: dto.pro_preparation_time,
        pro_servings: dto.pro_servings, pro_mdel: 0,
      }, select: productDetailSelect });
      return formatPrice(row);
    });
  }

  list(restaurantId: number, query: ListProductsDto) {
    const min = query.minPrice !== undefined ? new Prisma.Decimal(query.minPrice) : undefined;
    const max = query.maxPrice !== undefined ? new Prisma.Decimal(query.maxPrice) : undefined;
    if (min !== undefined && max !== undefined && min.gt(max)) throw new BadRequestException('El precio mínimo supera el máximo');
    return catalogRead(this.prisma, async db => {
      await requireRestaurant(db, restaurantId);
      if (query.categoryId !== undefined) await requireCategory(db, restaurantId, query.categoryId);
      const where: Prisma.productWhereInput = {
        ...scopedProduct(restaurantId), ...(query.categoryId !== undefined ? { cat_id: query.categoryId } : {}),
        ...(query.name ? { pro_name: { contains: query.name, mode: 'insensitive' } } : {}),
        ...(min !== undefined || max !== undefined ? { pro_price: { gte: min, lte: max } } : {}),
      };
      const orderBy: Prisma.productOrderByWithRelationInput[] = [{ [query.sortBy]: query.sortOrder },
        ...(query.sortBy === 'pro_id' ? [] : [{ pro_id: 'asc' as const }])];
      return this.listIn(db, query, where, productDetailSelect, orderBy);
    });
  }

  async menuList(db: Prisma.TransactionClient, restaurantId: number, categoryId: number, query: MenuQueryDto) {
    await requireCategory(db, restaurantId, categoryId);
    const where: Prisma.productWhereInput = { ...scopedProduct(restaurantId), cat_id: categoryId,
      ...(query.name ? { pro_name: { contains: query.name, mode: 'insensitive' } } : {}) };
    return this.listIn(db, query, where, publicListSelect, [{ pro_name: 'asc' }, { pro_id: 'asc' }]);
  }

  private async listIn(db: Prisma.TransactionClient, query: MenuQueryDto, where: Prisma.productWhereInput,
    select: typeof publicListSelect | typeof productDetailSelect, orderBy: Prisma.productOrderByWithRelationInput[]) {
    const [rows, total] = await Promise.all([
      db.product.findMany({ where, select, orderBy, skip: (query.page - 1) * query.limit, take: query.limit }),
      db.product.count({ where }),
    ]);
    return paginated(rows.map(formatPrice), total, query.page, query.limit);
  }

  async findIn(db: Prisma.TransactionClient, restaurantId: number, productId: number) {
    const row = await db.product.findFirst({ where: { ...scopedProduct(restaurantId), pro_id: productId }, select: productDetailSelect });
    if (!row) throw new NotFoundException('Producto no disponible');
    return formatPrice(row);
  }

  findOne(restaurantId: number, productId: number) {
    return catalogRead(this.prisma, db => this.findIn(db, restaurantId, productId));
  }

  private async currentProduct(db: Prisma.TransactionClient, restaurantId: number, productId: number) {
    const row = await db.product.findFirst({ where: { ...scopedProduct(restaurantId), pro_id: productId }, select: { cat_id: true, pro_name: true } });
    if (!row) throw new NotFoundException('Producto no disponible');
    return row;
  }

  private async checkHistory(db: Prisma.TransactionClient, productId: number) {
    const sold = await db.order_detail.findFirst({ where: { pro_id: productId }, select: { ord_id: true } });
    if (sold) throw new ConflictException('Este producto posee pedidos asociados. Para modificar su nombre, cambiar su categoría o eliminarlo, comuníquese con soporte.');
  }

  update(restaurantId: number, productId: number, dto: UpdateProductDto) {
    return catalogWrite(this.prisma, async db => {
      const { cat_id: source, pro_name } = await this.currentProduct(db, restaurantId, productId);
      const data = { cat_id: dto.cat_id, pro_name: dto.pro_name, pro_short_description: dto.pro_short_description,
        pro_long_description: dto.pro_long_description, pro_image: dto.pro_image,
        pro_price: dto.pro_price === undefined ? undefined : new Prisma.Decimal(dto.pro_price),
        pro_preparation_time: dto.pro_preparation_time, pro_servings: dto.pro_servings };
      if (Object.values(data).every(v => v === undefined)) throw new BadRequestException('No hay campos para actualizar');
      const target = dto.cat_id ?? source;
      if (target !== source) await requireCategory(db, restaurantId, target);
      if (target !== source || (dto.pro_name !== undefined && dto.pro_name !== pro_name)) {
        await this.checkHistory(db, productId);
      }
      await holdCategories(db, restaurantId, [source, target]);
      const changed = await db.product.updateMany({
        where: { ...scopedProduct(restaurantId), pro_id: productId, cat_id: source }, data,
      });
      if (changed.count !== 1) throw new ConflictException('El producto cambió durante la operación');
      return this.findIn(db, restaurantId, productId);
    });
  }

  remove(restaurantId: number, productId: number) {
    return catalogWrite(this.prisma, async db => {
      const { cat_id: source } = await this.currentProduct(db, restaurantId, productId);
      await this.checkHistory(db, productId);
      await holdCategories(db, restaurantId, [source]);
      const changed = await db.product.updateMany({
        where: { ...scopedProduct(restaurantId), pro_id: productId, cat_id: source }, data: { pro_mdel: 9 },
      });
      if (changed.count !== 1) throw new ConflictException('El producto cambió durante la operación');
    });
  }
}
