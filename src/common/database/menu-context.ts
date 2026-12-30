import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { AccountStatus, TableStatus, isCurrentAccountCoherent } from './table-account-rules';
import { accountContextSelect, findBlockingAccounts, resolveTableByToken } from './table-context';

/** Resolve the menu's read-only context in the very same snapshot as its data.
 * Stage 9 owns all account lifecycle operations; this service only checks
 * whether the existing state authorizes a menu response. Reuse its exported
 * QR, active-relation and blocking-account conditions without changing them.
 */
export async function resolveMenuContext(db: Prisma.TransactionClient, token: string): Promise<number> {
  const table = await resolveTableByToken(db, token, {
    dta_id: true, dta_status: true, branch: { select: { res_id: true } },
  });
  if (table.dta_status !== TableStatus.OCCUPIED) {
    throw new ConflictException('No existe un contexto de atención activo');
  }
  const accounts = await findBlockingAccounts(db, table.dta_id, accountContextSelect);
  const account = accounts[0];
  if (accounts.length !== 1 || account.tac_status !== AccountStatus.ACTIVE ||
      !isCurrentAccountCoherent(account, new Date())) {
    throw new ConflictException('No existe una cuenta activa y coherente para consultar el menú');
  }
  return table.branch.res_id;
}
