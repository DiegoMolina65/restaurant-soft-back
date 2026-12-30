import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { accountBlocksTable, activeBranch, activeTable, isQrToken } from './table-account-rules';

type Db = Prisma.TransactionClient;

export async function requireActiveBranch(db: Db, branchId: number) {
  const branch = await db.branch.findFirst({
    where: { bra_id: branchId, ...activeBranch }, select: { bra_id: true },
  });
  if (!branch) throw new NotFoundException('Sucursal no disponible');
}

// Keep the caller's transaction and projection. A QR can identify an unoccupied table.
export async function resolveTableByToken<S extends Prisma.dining_tableSelect>(
  db: Db, token: string, select: S,
) {
  if (!isQrToken(token)) throw new NotFoundException('Código QR no disponible');
  const table = await db.dining_table.findUnique({
    where: { dta_qr_code: token, ...activeTable }, select,
  });
  if (!table) throw new NotFoundException('Código QR no disponible');
  return table;
}

export const accountContextSelect = {
  tac_status: true, tac_mdel: true, tac_opened_at: true, tac_closed_at: true,
} satisfies Prisma.table_accountSelect;

// Two rows suffice to detect an ambiguous context, including inconsistent history.
export function findBlockingAccounts<S extends Prisma.table_accountSelect>(
  db: Db, tableId: number, select: S,
) {
  return db.table_account.findMany({
    where: { dta_id: tableId, ...accountBlocksTable }, select, take: 2,
  });
}
