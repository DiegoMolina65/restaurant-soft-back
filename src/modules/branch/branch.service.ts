import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { withPrismaErrors } from '../../common/database/prisma-errors';
import { paginated } from '../../common/http/pagination.dto';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { ListBranchesDto } from './dto/list-branches.dto';

const branchSelect = {
  bra_id: true, res_id: true, bra_name: true, bra_address: true, bra_phone: true,
} satisfies Prisma.branchSelect;

const activeBranch = { bra_mdel: 0, restaurant: { res_mdel: 0 } } satisfies Prisma.branchWhereInput;

@Injectable()
export class BranchService {
  constructor(protected readonly prisma: PrismaService) {}

  private async requireRestaurant(id: number) {
    const restaurant = await this.prisma.restaurant.findFirst({
      where: { res_id: id, res_mdel: 0 }, select: { res_id: true },
    });
    if (!restaurant) throw new NotFoundException('Restaurante no disponible');
  }

  create(restaurantId: number, dto: CreateBranchDto) {
    return withPrismaErrors(async () => {
      await this.requireRestaurant(restaurantId);
      return this.prisma.branch.create({
        data: { res_id: restaurantId, bra_name: dto.bra_name, bra_address: dto.bra_address, bra_phone: dto.bra_phone, bra_mdel: 0 },
        select: branchSelect,
      });
    });
  }

  list(query: ListBranchesDto, restaurantId = query.restaurantId) {
    return withPrismaErrors(async () => {
      const where: Prisma.branchWhereInput = {
        ...activeBranch,
        ...(restaurantId !== undefined ? { res_id: restaurantId } : {}),
        ...(query.name ? { bra_name: { contains: query.name, mode: 'insensitive' } } : {}),
      };
      const orderBy: Prisma.branchOrderByWithRelationInput[] = [
        query.sortBy === 'bra_name' ? { bra_name: query.sortOrder } : { bra_id: query.sortOrder },
        { bra_id: 'asc' },
      ];
      const [data, total] = await Promise.all([
        this.prisma.branch.findMany({ where, select: branchSelect, orderBy, skip: (query.page - 1) * query.limit, take: query.limit }),
        this.prisma.branch.count({ where }),
      ]);
      return paginated(data, total, query.page, query.limit);
    });
  }

  listForRestaurant(restaurantId: number, query: ListBranchesDto) {
    return withPrismaErrors(async () => {
      if (query.restaurantId !== undefined && query.restaurantId !== restaurantId) {
        throw new BadRequestException('El restaurante del filtro debe coincidir con la ruta');
      }
      await this.requireRestaurant(restaurantId);
      return this.list(query, restaurantId);
    });
  }

  findOne(id: number) {
    return withPrismaErrors(async () => {
      const branch = await this.prisma.branch.findFirst({
        where: { bra_id: id, ...activeBranch }, select: branchSelect,
      });
      if (!branch) throw new NotFoundException('Sucursal no disponible');
      return branch;
    });
  }

  update(id: number, dto: UpdateBranchDto) {
    return withPrismaErrors(async () => {
      await this.findOne(id);
      return this.prisma.branch.update({
        where: { bra_id: id, ...activeBranch },
        data: { bra_name: dto.bra_name, bra_address: dto.bra_address, bra_phone: dto.bra_phone },
        select: branchSelect,
      });
    });
  }

  remove(id: number) {
    return withPrismaErrors(async () => {
      await this.findOne(id);
      await this.prisma.branch.update({
        where: { bra_id: id, ...activeBranch }, data: { bra_mdel: 9 }, select: { bra_id: true },
      });
    });
  }
}
