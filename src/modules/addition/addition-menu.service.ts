import { Injectable } from '@nestjs/common';
import { resolveMenuContext } from '../../common/database/menu-context';
import { PrismaService } from '../../database/prisma.service';
import { catalogRead } from '../category/internal/catalog-rules';
import { AdditionQueryDto } from './dto/addition.dto';
import { AdditionService } from './addition.service';

@Injectable()
export class AdditionMenuService {
  constructor(private readonly prisma: PrismaService, private readonly additions: AdditionService) {}

  list(token: string, productId: number, query: AdditionQueryDto) {
    return catalogRead(this.prisma, async db => {
      const restaurantId = await resolveMenuContext(db, token);
      return this.additions.listIn(db, { restaurantId, productId }, query);
    });
  }
}
