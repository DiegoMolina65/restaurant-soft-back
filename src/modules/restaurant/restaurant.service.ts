import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { activeRestaurant } from '../../common/database/table-account-rules';
import { withPrismaErrors } from '../../common/database/prisma-errors';
import { paginated } from '../../common/http/pagination.dto';
import { CreateRestaurantDto } from './dto/create-restaurant.dto';
import { UpdateRestaurantDto } from './dto/update-restaurant.dto';
import { ListRestaurantsDto } from './dto/list-restaurants.dto';

const restaurantSelect = { res_id: true, res_name: true, res_image: true } satisfies Prisma.restaurantSelect;

@Injectable()
export class RestaurantService {
  constructor(protected readonly prisma: PrismaService) {}

  create(dto: CreateRestaurantDto) {
    return withPrismaErrors(() => this.prisma.restaurant.create({
      data: { res_name: dto.res_name, res_image: dto.res_image, res_mdel: 0 },
      select: restaurantSelect,
    }));
  }

  list(query: ListRestaurantsDto) {
    return withPrismaErrors(async () => {
      const where: Prisma.restaurantWhereInput = {
        ...activeRestaurant,
        ...(query.name ? { res_name: { contains: query.name, mode: 'insensitive' } } : {}),
      };
      const orderBy: Prisma.restaurantOrderByWithRelationInput[] = [
        query.sortBy === 'res_name' ? { res_name: query.sortOrder } : { res_id: query.sortOrder },
        { res_id: 'asc' },
      ];
      const [data, total] = await Promise.all([
        this.prisma.restaurant.findMany({ where, select: restaurantSelect, orderBy, skip: (query.page - 1) * query.limit, take: query.limit }),
        this.prisma.restaurant.count({ where }),
      ]);
      return paginated(data, total, query.page, query.limit);
    });
  }

  findOne(id: number) {
    return withPrismaErrors(async () => {
      const restaurant = await this.prisma.restaurant.findFirst({
        where: { res_id: id, ...activeRestaurant }, select: restaurantSelect,
      });
      if (!restaurant) throw new NotFoundException('Restaurante no disponible');
      return restaurant;
    });
  }

  update(id: number, dto: UpdateRestaurantDto) {
    return withPrismaErrors(async () => {
      await this.findOne(id);
      return this.prisma.restaurant.update({
        where: { res_id: id, ...activeRestaurant },
        data: { res_name: dto.res_name, res_image: dto.res_image },
        select: restaurantSelect,
      });
    });
  }

  remove(id: number) {
    return withPrismaErrors(async () => {
      await this.findOne(id);
      await this.prisma.restaurant.update({
        where: { res_id: id, ...activeRestaurant }, data: { res_mdel: 9 }, select: { res_id: true },
      });
    });
  }
}
