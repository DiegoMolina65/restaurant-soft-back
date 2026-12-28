import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { withPrismaErrors } from '../../common/database/prisma-errors';
import { paginated } from '../../common/http/pagination.dto';
import { CreateDiningTableDto } from './dto/create-dining-table.dto';
import { UpdateDiningTableDto } from './dto/update-dining-table.dto';
import { ListDiningTablesDto } from './dto/list-dining-tables.dto';
import { activeBranch, activeTable, accountBlocksTable, isQrToken } from '../../common/database/table-account-rules';

const tableSelect = {
  dta_id: true, bra_id: true, dta_number: true, dta_capacity: true,
  dta_status: true,
} satisfies Prisma.dining_tableSelect;

const tableCreationSelect = {
  ...tableSelect, dta_qr_code: true,
} satisfies Prisma.dining_tableSelect;

const protectedHistory = {
  OR: [accountBlocksTable, { customer_order: { some: {} } }],
} satisfies Prisma.table_accountWhereInput;

const statusNames: Record<number, string> = {
  1: 'AVAILABLE', 2: 'OCCUPIED', 3: 'TEMPORARILY_UNAVAILABLE', 4: 'OUT_OF_SERVICE',
};
const MAX_TOKEN_ATTEMPTS = 3;

function isUniqueConflict(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

@Injectable()
export class DiningTableService {
  constructor(protected readonly prisma: PrismaService) {}

  private async requireBranch(id: number, db: Prisma.TransactionClient = this.prisma) {
    const branch = await db.branch.findFirst({
      where: { bra_id: id, ...activeBranch }, select: { bra_id: true },
    });
    if (!branch) throw new NotFoundException('Sucursal no disponible');
  }

  private async requireTable(id: number, db: Prisma.TransactionClient = this.prisma) {
    const table = await db.dining_table.findFirst({
      where: { dta_id: id, ...activeTable }, select: tableSelect,
    });
    if (!table) throw new NotFoundException('Mesa no disponible');
    return table;
  }

  private async write<T>(operation: (db: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Conflicto concurrente; vuelva a intentar la operación');
      }
      throw error;
    }
  }

  create(branchId: number, dto: CreateDiningTableDto) {
    return withPrismaErrors(async () => {
      for (let attempt = 0; attempt < MAX_TOKEN_ATTEMPTS; attempt++) {
        const token = randomBytes(32).toString('base64url');
        try {
          return await this.write(async db => {
            await this.requireBranch(branchId, db);
            return db.dining_table.create({
              data: { bra_id: branchId, dta_number: dto.dta_number, dta_capacity: dto.dta_capacity, dta_qr_code: token, dta_mdel: 0 },
              select: tableCreationSelect,
            });
          });
        } catch (error) {
          if (!isUniqueConflict(error) || attempt === MAX_TOKEN_ATTEMPTS - 1) throw error;
          // The PG adapter may report an index rather than field names. Confirm
          // the attempted token exists before retrying a uniqueness conflict.
          const duplicateToken = await this.prisma.dining_table.findUnique({
            where: { dta_qr_code: token }, select: { dta_id: true },
          });
          if (!duplicateToken) throw error;
        }
      }
      throw new ConflictException('No se pudo generar un código QR único');
    });
  }

  list(query: ListDiningTablesDto, branchId = query.branchId) {
    return withPrismaErrors(async () => {
      const where: Prisma.dining_tableWhereInput = {
        ...activeTable,
        ...(branchId !== undefined ? { bra_id: branchId } : {}),
        ...(query.dta_status !== undefined ? { dta_status: query.dta_status } : {}),
        ...(query.name ? { dta_number: { contains: query.name, mode: 'insensitive' } } : {}),
      };
      const orderBy: Prisma.dining_tableOrderByWithRelationInput[] = [
        { [query.sortBy]: query.sortOrder },
        ...(query.sortBy === 'dta_id' ? [] : [{ dta_id: 'asc' as const }]),
      ];
      const [data, total] = await Promise.all([
        this.prisma.dining_table.findMany({ where, select: tableSelect, orderBy, skip: (query.page - 1) * query.limit, take: query.limit }),
        this.prisma.dining_table.count({ where }),
      ]);
      return paginated(data, total, query.page, query.limit);
    });
  }

  listForBranch(branchId: number, query: ListDiningTablesDto) {
    return withPrismaErrors(async () => {
      if (query.branchId !== undefined && query.branchId !== branchId) {
        throw new BadRequestException('La sucursal del filtro debe coincidir con la ruta');
      }
      await this.requireBranch(branchId);
      return this.list(query, branchId);
    });
  }

  findOne(id: number) {
    return withPrismaErrors(() => this.requireTable(id));
  }

  update(id: number, dto: UpdateDiningTableDto) {
    return withPrismaErrors(() => this.write(async db => {
      const table = await this.requireTable(id, db);
      const changesStatus = dto.dta_status !== undefined && dto.dta_status !== table.dta_status;
      if (dto.dta_status !== undefined && ![1, 3, 4].includes(dto.dta_status)) {
        throw new BadRequestException('Estado no permitido para actualización manual');
      }
      if (changesStatus) {
        const account = await db.table_account.findFirst({
          where: { dta_id: id, ...accountBlocksTable }, select: { tac_id: true },
        });
        if (table.dta_status === 2 || account) {
          throw new ConflictException('La mesa está ocupada o tiene una cuenta sin cerrar');
        }
      }
      return db.dining_table.update({
        where: {
          dta_id: id, ...activeTable,
          ...(changesStatus ? { dta_status: table.dta_status, table_account: { none: accountBlocksTable } } : {}),
        },
        data: { dta_number: dto.dta_number, dta_capacity: dto.dta_capacity, dta_status: dto.dta_status },
        select: tableSelect,
      });
    }));
  }

  remove(id: number) {
    return withPrismaErrors(() => this.write(async db => {
      const table = await this.requireTable(id, db);
      const account = await db.table_account.findFirst({
        where: { dta_id: id, ...protectedHistory }, select: { tac_id: true },
      });
      if (table.dta_status === 2 || account) {
        throw new ConflictException('La mesa está ocupada, tiene una cuenta sin cerrar o pedidos asociados');
      }
      await db.dining_table.update({
        where: { dta_id: id, ...activeTable, dta_status: table.dta_status, table_account: { none: protectedHistory } },
        data: { dta_mdel: 9 }, select: { dta_id: true },
      });
    }));
  }

  resolveQr(token: string) {
    return withPrismaErrors(async () => {
      // Invalid and missing tokens share a 404.
      if (!isQrToken(token)) {
        throw new NotFoundException('Código QR no disponible');
      }
      const table = await this.prisma.dining_table.findUnique({
        where: { dta_qr_code: token, ...activeTable },
        select: {
          dta_number: true, dta_status: true,
          branch: { select: { bra_name: true, restaurant: { select: { res_name: true, res_image: true } } } },
          table_account: { where: accountBlocksTable, take: 1, select: { tac_id: true } },
        },
      });
      if (!table || !statusNames[table.dta_status]) throw new NotFoundException('Código QR no disponible');
      return {
        table: { dta_number: table.dta_number, dta_status: table.dta_status, status: statusNames[table.dta_status] },
        branch: { bra_name: table.branch.bra_name },
        restaurant: table.branch.restaurant,
        canStartNewAccount: table.dta_status === 1 && table.table_account.length === 0,
      };
    });
  }
}
