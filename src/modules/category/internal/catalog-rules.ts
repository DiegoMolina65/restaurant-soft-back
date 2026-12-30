import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { withPrismaErrors } from '../../../common/database/prisma-errors';

export const activeCategory = { cat_mdel: 0, restaurant: { res_mdel: 0 } } satisfies Prisma.categoryWhereInput;
export const scopedCategory = (restaurantId: number) => ({ ...activeCategory, res_id: restaurantId });

export async function requireRestaurant(db: Prisma.TransactionClient, restaurantId: number) {
  const restaurant = await db.restaurant.findFirst({ where: { res_id: restaurantId, res_mdel: 0 }, select: { res_id: true } });
  if (!restaurant) throw new NotFoundException('Restaurante no disponible');
}

export async function requireCategory(db: Prisma.TransactionClient, restaurantId: number, categoryId: number) {
  const category = await db.category.findFirst({ where: { ...scopedCategory(restaurantId), cat_id: categoryId }, select: { cat_id: true } });
  if (!category) throw new NotFoundException('Categoría no disponible');
}

// Lock the same physical row that category removal writes. Acquire multiple
// category rows in ID order on transfers to reduce lock-order deadlocks.
export async function holdCategories(db: Prisma.TransactionClient, restaurantId: number, ids: number[]) {
  for (const cat_id of [...new Set(ids)].sort((a, b) => a - b)) {
    const held = await db.category.updateMany({ where: { ...scopedCategory(restaurantId), cat_id }, data: { cat_mdel: 0 } });
    if (held.count !== 1) throw new ConflictException('La categoría cambió durante la operación');
  }
}

export function catalogRead<T>(prisma: PrismaService, op: (db: Prisma.TransactionClient) => Promise<T>) {
  return withPrismaErrors(() => prisma.$transaction(op, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }));
}

export function catalogWrite<T>(prisma: PrismaService, op: (db: Prisma.TransactionClient) => Promise<T>) {
  return withPrismaErrors(async () => {
    try {
      return await prisma.$transaction(op, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Conflicto concurrente; vuelva a intentar la operación');
      }
      throw error;
    }
  });
}

