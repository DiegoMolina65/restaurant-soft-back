import type { Prisma } from '../../generated/prisma/client';

export const AccountStatus = {
  ACTIVE: 1, ACCOUNTS_RECEIVABLE: 2, CLOSED: 3, CANCELLED: 4,
} as const;

export const TableStatus = {
  AVAILABLE: 1, OCCUPIED: 2, TEMPORARILY_UNAVAILABLE: 3, OUT_OF_SERVICE: 4,
} as const;

export const accountStatusNames = {
  1: 'ACTIVE', 2: 'ACCOUNTS_RECEIVABLE', 3: 'CLOSED', 4: 'CANCELLED',
} as const;

export const tableStatusNames: Readonly<Record<number, string>> = {
  [TableStatus.AVAILABLE]: 'AVAILABLE',
  [TableStatus.OCCUPIED]: 'OCCUPIED',
  [TableStatus.TEMPORARILY_UNAVAILABLE]: 'TEMPORARILY_UNAVAILABLE',
  [TableStatus.OUT_OF_SERVICE]: 'OUT_OF_SERVICE',
};

export const activeRestaurant = { res_mdel: 0 } satisfies Prisma.restaurantWhereInput;
export const activeBranch = { bra_mdel: 0, restaurant: activeRestaurant } satisfies Prisma.branchWhereInput;
export const activeTable = { dta_mdel: 0, branch: activeBranch } satisfies Prisma.dining_tableWhereInput;

// Fail closed for historic inconsistencies: an unknown/nonterminal state or
// missing closure blocks reuse even when the account was logically deleted.
export const accountBlocksTable = {
  OR: [
    { tac_status: { notIn: [AccountStatus.CLOSED, AccountStatus.CANCELLED] } },
    { tac_closed_at: null },
  ],
} satisfies Prisma.table_accountWhereInput;

export function isQrToken(token: string): boolean {
  return token.length === 43 && /^[A-Za-z0-9_-]{43}$/.test(token);
}

type AccountDates = Pick<Prisma.table_accountGetPayload<{}>, 'tac_mdel' | 'tac_closed_at' | 'tac_opened_at'>;

// Each caller decides which business states are allowed (ACTIVE vs ACTIVE or CxC).
export function isCurrentAccountCoherent(account: AccountDates, now: Date): boolean {
  return account.tac_mdel === 0 && account.tac_closed_at === null &&
    account.tac_opened_at !== null && Number.isFinite(account.tac_opened_at.getTime()) &&
    account.tac_opened_at <= now;
}
