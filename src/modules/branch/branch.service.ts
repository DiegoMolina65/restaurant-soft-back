import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class BranchService {
  constructor(protected readonly prisma: PrismaService) {}
}
