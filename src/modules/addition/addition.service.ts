import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { paginated } from '../../common/http/pagination.dto';
import { catalogRead, catalogWrite, scopedCategory } from '../category/internal/catalog-rules';
import { RestaurantProductParamsDto as Parent } from '../product/dto/product-params.dto';
import { AdditionParamsDto, AdditionQueryDto, CreateAdditionDto, ListAdditionsDto, UpdateAdditionDto } from './dto/addition.dto';

type Db = Prisma.TransactionClient;
const publicFields = { add_id: true, add_name: true, add_price: true } as const;
const adminFields = { ...publicFields, pro_id: true } as const;
const format = <T extends { add_price: Prisma.Decimal }>(row: T) => ({ ...row, add_price: row.add_price.toFixed(2) });
const activeProduct = (p: Parent) => ({
  pro_id: p.productId, pro_mdel: 0, category: scopedCategory(p.restaurantId),
});
const scope = (p: Parent) => ({ product: activeProduct(p), pro_id: p.productId, add_mdel: 0 });

@Injectable()
export class AdditionService {
  constructor(private readonly prisma: PrismaService) {}

  private async requireProduct(db: Db, p: Parent) {
    const product = await db.product.findFirst({ where: activeProduct(p), select: { pro_id: true } });
    if (!product) throw new NotFoundException('Producto no disponible');
  }

  private async find(db: Db, p: AdditionParamsDto) {
    const row = await db.addition.findFirst({
      where: { ...scope(p), add_id: p.additionId }, select: adminFields,
    });
    if (!row) throw new NotFoundException('Adicional no disponible');
    return row;
  }

  private async checkName(db: Db, p: Parent, name: string, exclude?: number) {
    // Prisma usa ILIKE en PostgreSQL. Tratar los comodines del nombre como texto.
    const literal = name.replace(/[\\%_]/g, '\\$&');
    const duplicate = await db.addition.findFirst({
      where: { ...scope(p), add_name: { equals: literal, mode: 'insensitive' },
        ...(exclude === undefined ? {} : { add_id: { not: exclude } }) },
      select: { add_id: true },
    });
    if (duplicate) throw new ConflictException('El producto ya tiene un adicional con ese nombre');
  }

  private async checkHistory(db: Db, id: number) {
    const used = await db.order_detail_addition.findFirst({ where: { add_id: id }, select: { oda_id: true } });
    if (used) throw new ConflictException('Este adicional posee pedidos asociados. Para modificar su nombre o eliminarlo, comuníquese con soporte.');
  }

  create(p: Parent, body: CreateAdditionDto) {
    return catalogWrite(this.prisma, async db => {
      await this.requireProduct(db, p);
      await this.checkName(db, p, body.add_name);
      return format(await db.addition.create({
        data: { pro_id: p.productId, add_name: body.add_name, add_price: new Prisma.Decimal(body.add_price), add_mdel: 0 },
        select: adminFields,
      }));
    });
  }

  detail(p: AdditionParamsDto) {
    return catalogRead(this.prisma, async db => format(await this.find(db, p)));
  }

  list(p: Parent, query: ListAdditionsDto) {
    return catalogRead(this.prisma, db => this.listIn(db, p, query, query));
  }

  async listIn(db: Db, p: Parent, query: AdditionQueryDto, admin?: ListAdditionsDto) {
    const min = admin?.minPrice === undefined ? undefined : new Prisma.Decimal(admin.minPrice);
    const max = admin?.maxPrice === undefined ? undefined : new Prisma.Decimal(admin.maxPrice);
    if (min && max && min.gt(max)) throw new BadRequestException('El precio mínimo supera el máximo');
    await this.requireProduct(db, p);
    const where: Prisma.additionWhereInput = {
      ...scope(p),
      ...(query.name ? { add_name: { contains: query.name, mode: 'insensitive' } } : {}),
      ...(min || max ? { add_price: { gte: min, lte: max } } : {}),
    };
    const sort = admin?.sortBy ?? 'add_name';
    const orderBy: Prisma.additionOrderByWithRelationInput[] = [{ [sort]: admin?.sortOrder ?? 'asc' }];
    if (sort !== 'add_id') orderBy.push({ add_id: 'asc' });
    const { page, limit } = query;
    const [rows, count] = await Promise.all([
      db.addition.findMany({ where, select: admin ? adminFields : publicFields, orderBy, skip: (page - 1) * limit, take: limit }),
      db.addition.count({ where }),
    ]);
    return paginated(rows.map(format), count, page, limit);
  }

  private async change(db: Db, p: AdditionParamsDto, data: Prisma.additionUpdateManyMutationInput) {
    const result = await db.addition.updateMany({ where: { ...scope(p), add_id: p.additionId }, data });
    if (result.count !== 1) throw new ConflictException('El adicional cambió durante la operación');
  }

  update(p: AdditionParamsDto, body: UpdateAdditionDto) {
    if (body.add_name === undefined && body.add_price === undefined) throw new BadRequestException('No hay campos para actualizar');
    return catalogWrite(this.prisma, async db => {
      const current = await this.find(db, p);
      if (body.add_name !== undefined && body.add_name !== current.add_name) {
        await this.checkHistory(db, p.additionId);
        await this.checkName(db, p, body.add_name, p.additionId);
      }
      await this.change(db, p, {
        add_name: body.add_name,
        add_price: body.add_price === undefined ? undefined : new Prisma.Decimal(body.add_price),
      });
      return format(await this.find(db, p));
    });
  }

  remove(p: AdditionParamsDto) {
    return catalogWrite(this.prisma, async db => {
      await this.find(db, p);
      await this.checkHistory(db, p.additionId);
      await this.change(db, p, { add_mdel: 9 });
    });
  }
}
