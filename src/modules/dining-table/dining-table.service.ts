import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class DiningTableService {
  constructor(protected readonly prisma: PrismaService) {}
}
