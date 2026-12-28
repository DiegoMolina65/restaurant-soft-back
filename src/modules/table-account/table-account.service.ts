import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { withPrismaErrors } from '../../common/database/prisma-errors';
import { AccountStatus, TableStatus, accountStatusNames, activeBranch, activeTable, accountBlocksTable, isQrToken } from '../../common/database/table-account-rules';
import { paginated, PaginationDto } from '../../common/http/pagination.dto';
import tableAccountConfig from '../../config/table-account.config';
import { TableAccountClock } from './table-account-clock';
import { ListTableAccountsDto } from './dto/list-table-accounts.dto';

const accountSelect = {
  tac_id: true, dta_id: true, tac_status: true, tac_subtotal: true,
  tac_total: true, tac_opened_at: true, tac_closed_at: true,
} satisfies Prisma.table_accountSelect;
const accountStateSelect = {
  tac_id: true, tac_status: true, tac_mdel: true, tac_opened_at: true, tac_closed_at: true,
} satisfies Prisma.table_accountSelect;
type AccountState = Prisma.table_accountGetPayload<{ select: typeof accountStateSelect }>;
const visibleAccount = { tac_mdel: 0, dining_table: activeTable } satisfies Prisma.table_accountWhereInput;
const minute = 60_000;

@Injectable()
export class TableAccountService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(tableAccountConfig.KEY) private readonly config: ConfigType<typeof tableAccountConfig>,
    private readonly clock: TableAccountClock,
  ) {}

  private async write<T>(operation: (db: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return withPrismaErrors(async () => {
      try {
        return await this.prisma.$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
          throw new ConflictException('Conflicto concurrente; vuelva a intentar la operación');
        }
        throw error;
      }
    });
  }

  private read<T>(operation: (db: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return withPrismaErrors(() => this.prisma.$transaction(operation, {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    }));
  }

  private async tableByToken(db: Prisma.TransactionClient, token: string) {
    if (!isQrToken(token)) throw new NotFoundException('Código QR no disponible');
    const table = await db.dining_table.findUnique({
      where: { dta_qr_code: token, ...activeTable },
      select: { dta_id: true, dta_status: true },
    });
    if (!table) throw new NotFoundException('Código QR no disponible');
    return table;
  }

  private blockingAccounts(db: Prisma.TransactionClient, tableId: number) {
    return db.table_account.findMany({
      where: { dta_id: tableId, ...accountBlocksTable }, select: accountStateSelect, take: 2,
    });
  }

  private validCurrent(account: AccountState, now: Date): boolean {
    return account.tac_mdel === 0 &&
      (account.tac_status === AccountStatus.ACTIVE || account.tac_status === AccountStatus.ACCOUNTS_RECEIVABLE) &&
      account.tac_closed_at === null && account.tac_opened_at !== null &&
      Number.isFinite(account.tac_opened_at.getTime()) && account.tac_opened_at <= now;
  }

  private publicContext(status: number) {
    return {
      exists: true,
      status: status === AccountStatus.ACTIVE ? accountStatusNames[1] : accountStatusNames[2],
      canReceiveOrders: status === AccountStatus.ACTIVE,
    };
  }

  open(token: string) {
    return this.write(async db => {
      const table = await this.tableByToken(db, token);
      if (table.dta_status !== TableStatus.AVAILABLE ||
          (await this.blockingAccounts(db, table.dta_id)).length !== 0) {
        throw new ConflictException('La mesa no está disponible para una nueva cuenta');
      }
      // Both account and table writes contend on the same physical table row.
      // Serializable + conditional update prevents two openers committing.
      const occupied = await db.dining_table.updateMany({
        where: { dta_id: table.dta_id, ...activeTable, dta_status: TableStatus.AVAILABLE,
          table_account: { none: accountBlocksTable } },
        data: { dta_status: TableStatus.OCCUPIED },
      });
      if (occupied.count !== 1) throw new ConflictException('La mesa ya no está disponible');
      const created = await db.table_account.create({
        data: { dta_id: table.dta_id, tac_status: AccountStatus.ACTIVE, tac_mdel: 0,
          tac_opened_at: this.clock.now(), tac_closed_at: null,
          tac_subtotal: new Prisma.Decimal(0), tac_total: new Prisma.Decimal(0) },
        select: { tac_status: true },
      });
      return this.publicContext(created.tac_status);
    });
  }

  current(token: string) {
    return this.read(async db => {
      const table = await this.tableByToken(db, token);
      const accounts = await this.blockingAccounts(db, table.dta_id);
      if (accounts.length === 0) {
        if (table.dta_status === TableStatus.OCCUPIED) throw new ConflictException('Estado de mesa y cuenta inconsistente');
        throw new NotFoundException('Cuenta no disponible');
      }
      if (accounts.length !== 1 || table.dta_status !== TableStatus.OCCUPIED ||
          !this.validCurrent(accounts[0], this.clock.now())) {
        throw new ConflictException('Estado de mesa y cuenta inconsistente');
      }
      return this.publicContext(accounts[0].tac_status);
    });
  }

  history(tableId: number, query: ListTableAccountsDto) {
    return this.read(async db => {
      const table = await db.dining_table.findFirst({
        where: { dta_id: tableId, ...activeTable }, select: { dta_id: true },
      });
      if (!table) throw new NotFoundException('Mesa no disponible');
      const where: Prisma.table_accountWhereInput = {
        ...visibleAccount, dta_id: tableId,
        ...(query.tac_status !== undefined ? { tac_status: query.tac_status } : {}),
      };
      const orderBy: Prisma.table_accountOrderByWithRelationInput[] = [
        { [query.sortBy]: query.sortOrder },
        ...(query.sortBy === 'tac_id' ? [] : [{ tac_id: 'asc' as const }]),
      ];
      const [data, total] = await Promise.all([
        db.table_account.findMany({ where, select: accountSelect, orderBy,
          skip: (query.page - 1) * query.limit, take: query.limit }),
        db.table_account.count({ where }),
      ]);
      return paginated(data, total, query.page, query.limit);
    });
  }

  findOne(id: number) {
    return withPrismaErrors(async () => {
      const account = await this.prisma.table_account.findFirst({
        where: { tac_id: id, ...visibleAccount }, select: accountSelect,
      });
      if (!account) throw new NotFoundException('Cuenta no disponible');
      return account;
    });
  }

  receivable(id: number) { return this.transition(id, AccountStatus.ACCOUNTS_RECEIVABLE); }
  close(id: number) { return this.transition(id, AccountStatus.CLOSED); }
  cancel(id: number) { return this.transition(id, AccountStatus.CANCELLED); }

  private transition(id: number, target: 2 | 3 | 4) {
    return this.write(async db => {
      const account = await db.table_account.findFirst({
        where: { tac_id: id, ...visibleAccount },
        select: { ...accountSelect, tac_mdel: true,
          dining_table: { select: { dta_status: true } },
          customer_order: { take: 1, select: { cus_id: true } } },
      });
      if (!account) throw new NotFoundException('Cuenta no disponible');
      const now = this.clock.now();
      const blockers = await this.blockingAccounts(db, account.dta_id);
      if (account.dining_table.dta_status !== TableStatus.OCCUPIED || blockers.length !== 1 ||
          blockers[0].tac_id !== id || !this.validCurrent(account, now)) {
        throw new ConflictException('Estado de mesa y cuenta inconsistente o cuenta finalizada');
      }
      const active = account.tac_status === AccountStatus.ACTIVE;
      const receivable = account.tac_status === AccountStatus.ACCOUNTS_RECEIVABLE;
      const empty = account.customer_order.length === 0 && account.tac_total.isZero() && account.tac_subtotal.isZero();
      const allowed = (target === AccountStatus.ACCOUNTS_RECEIVABLE && active) ||
        (target === AccountStatus.CLOSED && (receivable || (active && empty))) ||
        (target === AccountStatus.CANCELLED && active && empty);
      if (!allowed) throw new ConflictException('Transición de cuenta no permitida');

      // Write the coordinating row first, even on ACTIVE -> CXC. This also
      // contends with stage 8 edits or logical deletion of the same table.
      const held = await db.dining_table.updateMany({
        where: { dta_id: account.dta_id, ...activeTable, dta_status: TableStatus.OCCUPIED },
        data: { dta_status: TableStatus.OCCUPIED },
      });
      if (held.count !== 1) throw new ConflictException('La mesa cambió durante la operación');

      const terminal = target !== AccountStatus.ACCOUNTS_RECEIVABLE;
      const requiresEmpty = terminal && active;
      const changed = await db.table_account.updateMany({
        where: { tac_id: id, ...visibleAccount, tac_status: account.tac_status,
          tac_closed_at: null, ...(requiresEmpty ? {
            customer_order: { none: {} }, tac_total: 0, tac_subtotal: 0,
          } : {}) },
        data: { tac_status: target, ...(terminal ? { tac_closed_at: now } : {}) },
      });
      if (changed.count !== 1) throw new ConflictException('La cuenta cambió durante la operación');
      if (terminal) {
        const released = await db.dining_table.updateMany({
          where: { dta_id: account.dta_id, ...activeTable, dta_status: TableStatus.OCCUPIED,
            table_account: { none: accountBlocksTable } },
          data: { dta_status: TableStatus.AVAILABLE },
        });
        if (released.count !== 1) throw new ConflictException('No se puede liberar la mesa');
      }
      const result = await db.table_account.findFirst({ where: { tac_id: id, ...visibleAccount }, select: accountSelect });
      if (!result) throw new ConflictException('La cuenta cambió durante la operación');
      return result;
    });
  }

  alerts(branchId: number, query: PaginationDto) {
    return this.read(async db => {
      const branch = await db.branch.findFirst({
        where: { bra_id: branchId, ...activeBranch }, select: { bra_id: true },
      });
      if (!branch) throw new NotFoundException('Sucursal no disponible');
      const now = this.clock.now();
      const { reviewMinutes, advanceMinutes } = this.config;
      const cutoff = new Date(now.getTime() - (reviewMinutes - advanceMinutes) * minute);
      const branchTables = { ...activeTable, bra_id: branchId, dta_status: TableStatus.OCCUPIED };
      // Detect duplicate/inconsistent blockers in one scoped grouping query;
      // exclude them before pagination, rather than filtering a page in memory.
      const conflicts = await db.table_account.groupBy({
        by: ['dta_id'], where: { ...accountBlocksTable, dining_table: branchTables },
        _count: { _all: true }, having: { dta_id: { _count: { gt: 1 } } },
      });
      const where: Prisma.table_accountWhereInput = {
        tac_mdel: 0, tac_status: AccountStatus.ACTIVE, tac_closed_at: null,
        tac_opened_at: { lte: cutoff }, customer_order: { none: {} },
        tac_total: 0, tac_subtotal: 0,
        dining_table: branchTables,
        ...(conflicts.length ? { dta_id: { notIn: conflicts.map(c => c.dta_id) } } : {}),
      };
      const [rows, total] = await Promise.all([
        db.table_account.findMany({
          where, select: { tac_id: true, dta_id: true, tac_opened_at: true,
            dining_table: { select: { dta_number: true } } },
          orderBy: [{ tac_opened_at: query.sortOrder }, { tac_id: 'asc' }],
          skip: (query.page - 1) * query.limit, take: query.limit,
        }),
        db.table_account.count({ where }),
      ]);
      const data = rows.map(row => {
        // The database's lte filter excludes null timestamps.
        const opened = row.tac_opened_at!;
        const elapsed = now.getTime() - opened.getTime();
        const priority = elapsed >= reviewMinutes * minute;
        return {
          alertKey: 'table-account-' + row.tac_id + (priority ? '-priority' : '-preventive'),
          accountId: row.tac_id, tableId: row.dta_id, tableNumber: row.dining_table.dta_number,
          openedAt: opened, elapsedMinutes: Math.floor(elapsed / minute), reviewMinutes,
          alertType: priority ? 'PRIORITY_REVIEW' : 'PREVENTIVE_REVIEW',
          alertStartsAt: new Date(opened.getTime() + (priority ? reviewMinutes : reviewMinutes - advanceMinutes) * minute),
          requiresManualReview: true,
        };
      });
      return paginated(data, total, query.page, query.limit);
    });
  }
}
