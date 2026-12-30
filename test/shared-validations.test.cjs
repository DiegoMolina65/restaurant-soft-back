const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fixture, token } = require('./catalog.test.cjs');
const { TableAccountService } = require('../dist/modules/table-account/table-account.service');
const { resolveMenuContext } = require('../dist/common/database/menu-context');
const { resolveTableByToken, requireActiveBranch, findBlockingAccounts, accountContextSelect } =
  require('../dist/common/database/table-context');
const { activeRestaurant, activeBranch, activeTable, TableStatus, tableStatusNames, isCurrentAccountCoherent } =
  require('../dist/common/database/table-account-rules');

test('Las condiciones de actividad se heredan hasta la mesa', async () => {
  assert.deepEqual(activeRestaurant, { res_mdel: 0 });
  assert.deepEqual(activeBranch, { bra_mdel: 0, restaurant: activeRestaurant });
  assert.deepEqual(activeTable, { dta_mdel: 0, branch: activeBranch });
  for (const [name, id] of Object.entries(TableStatus)) assert.equal(tableStatusNames[id], name);
  const { prisma } = fixture();
  await requireActiveBranch(prisma, 1);
  for (const id of [3, 4, 99]) await assert.rejects(requireActiveBranch(prisma, id), { status: 404 });
});

test('El QR admite mesa disponible y respeta la selección sin consultar cuentas extra', async () => {
  const { prisma, state } = fixture();
  const select = { dta_id: true, dta_status: true };
  await assert.rejects(resolveTableByToken(prisma, 'bad', select), { status: 404 });
  assert.equal(state.calls.length, 0);
  const table = await resolveTableByToken(prisma, token(2), select);
  assert.deepEqual(table, { dta_id: 2, dta_status: TableStatus.AVAILABLE });
  assert.equal(state.calls.length, 1);
  assert.deepEqual(state.calls[0].args.select, select);
  for (const id of [4, 9, 10, 99]) {
    await assert.rejects(resolveTableByToken(prisma, token(id), select), { status: 404 });
  }
  await assert.rejects(resolveMenuContext(prisma, token(2)), { status: 409 });
});

test('La coherencia temporal usa el reloj suministrado, incluida la apertura exacta', () => {
  const now = new Date('2026-01-01T12:00:00Z');
  const account = { tac_mdel: 0, tac_opened_at: now, tac_closed_at: null };
  assert.equal(isCurrentAccountCoherent(account, now), true);
  for (const change of [{ tac_mdel: null }, { tac_mdel: 9 }, { tac_closed_at: now },
    { tac_opened_at: null }, { tac_opened_at: new Date(NaN) }, { tac_opened_at: new Date(+now + 1) }]) {
    assert.equal(isCurrentAccountCoherent({ ...account, ...change }, now), false);
  }
});

test('CxC sigue vigente para cuentas y queda excluida del menú', async () => {
  const { prisma, state } = fixture();
  const before = structuredClone(state.data);
  const service = new TableAccountService(prisma, {}, { now: () => new Date() });
  assert.deepEqual(await service.current(token(3)), {
    exists: true, status: 'ACCOUNTS_RECEIVABLE', canReceiveOrders: false,
  });
  await assert.rejects(resolveMenuContext(prisma, token(3)), { status: 409 });
  assert.equal(await resolveMenuContext(prisma, token(1)), 1);
  assert.deepEqual(state.data, before);
});

test('Los bloqueos se limitan a dos sin ocultar cuentas inconsistentes', async () => {
  const { prisma, state } = fixture();
  for (const tac_id of [100, 101]) {
    state.data.table_account.push({ ...state.data.table_account[0], tac_id, tac_mdel: 9, tac_status: 99 });
  }
  const rows = await findBlockingAccounts(prisma, 1, accountContextSelect);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].tac_status, 99);
  assert.ok(!('tac_id' in rows[0]));
  await assert.rejects(resolveMenuContext(prisma, token(1)), { status: 409 });
});
