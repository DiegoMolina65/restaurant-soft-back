require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Global, Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { Prisma } = require('../dist/generated/prisma/client');
const { PrismaService } = require('../dist/database/prisma.service');
const { DiningTableModule } = require('../dist/modules/dining-table/dining-table.module');
const { createValidationPipe } = require('../dist/common/http/validation');
const { inMemoryRequest } = require('./in-memory-request.cjs');

const token = () => randomBytes(32).toString('base64url');
function fixture() {
  const tables = [
    [1, 1, 'A1', 1, 0], [2, 1, 'A2', 2, 0], [3, 1, 'A3', 3, 0],
    [4, 1, 'A4', 4, 0], [5, 1, 'A5', 1, 9], [6, 2, 'B1', 1, 0],
    [7, 3, 'C1', 1, 0], [8, 4, 'D1', 1, 0], [9, 1, 'A9', 1, 0],
    [10, 1, 'A10', 1, 0], [11, 1, 'A11', 1, 0],
  ].map(([dta_id, bra_id, dta_number, dta_status, dta_mdel]) => ({
    dta_id, bra_id, dta_number, dta_status, dta_mdel, dta_qr_code: token(), dta_capacity: 4,
  }));
  const store = {
    restaurants: [
      { res_id: 1, res_name: 'Centro', res_image: null, res_mdel: 0 },
      { res_id: 2, res_name: 'Eliminado', res_image: null, res_mdel: 9 },
    ],
    branches: [
      { bra_id: 1, res_id: 1, bra_name: 'Centro', bra_mdel: 0, bra_phone: 'private' },
      { bra_id: 2, res_id: 1, bra_name: 'Norte', bra_mdel: 0 },
      { bra_id: 3, res_id: 1, bra_name: 'Eliminada', bra_mdel: 9 },
      { bra_id: 4, res_id: 2, bra_name: 'Oculta', bra_mdel: 0 },
    ],
    tables,
    accounts: [
      { tac_id: 1, dta_id: 2, tac_closed_at: null, tac_status: 1, tac_mdel: 0 },
      { tac_id: 2, dta_id: 9, tac_closed_at: null, tac_status: 7, tac_mdel: 0 },
      { tac_id: 3, dta_id: 10, tac_closed_at: new Date(), tac_status: 3, tac_mdel: 0 },
      { tac_id: 4, dta_id: 11, tac_closed_at: new Date(), tac_status: 3, tac_mdel: 0 },
    ],
    orders: [{ cus_id: 1, tac_id: 3, cus_mdel: 9 }],
    writes: [], tableCalls: [], attempts: 0, collisions: 0, failNext: null,
  };
  const related = (row, key) => {
    switch (key) {
      case 'restaurant': return store.restaurants.find(r => r.res_id === row.res_id);
      case 'branch': return store.branches.find(r => r.bra_id === row.bra_id);
      case 'table_account': return store.accounts.filter(r => r.dta_id === row.dta_id);
      case 'customer_order': return store.orders.filter(r => r.tac_id === row.tac_id);
      default: return undefined;
    }
  };
  function matches(row, where = {}) {
    return row && Object.entries(where).every(([key, value]) => {
      if (key === 'OR') return value.some(v => matches(row, v));
      if (key === 'AND') return value.every(v => matches(row, v));
      if (value && typeof value === 'object' && 'notIn' in value) return !value.notIn.includes(row[key]);
      if (value && typeof value === 'object' && 'contains' in value)
        return row[key].toLowerCase().includes(value.contains.toLowerCase());
      const rel = related(row, key);
      if (Array.isArray(rel)) {
        if ('some' in value) return rel.some(r => matches(r, value.some));
        if ('none' in value) return !rel.some(r => matches(r, value.none));
      }
      if (rel) return matches(rel, value);
      return row[key] === value;
    });
  }
  function project(row, select) {
    if (!row) return null;
    return Object.fromEntries(Object.entries(select).map(([key, spec]) => {
      if (spec === true) return [key, row[key]];
      const rel = related(row, key);
      if (Array.isArray(rel)) return [key, rel.filter(r => matches(r, spec.where)).slice(0, spec.take).map(r => project(r, spec.select))];
      return [key, project(rel, spec.select)];
    }));
  }
  const error = (code) => new Prisma.PrismaClientKnownRequestError('internal secret', { code, clientVersion: '7' });
  const find = rows => async ({ where, select }) => project(rows.find(r => matches(r, where)), select);
  const checkUnique = (row, exclude) => {
    if (tables.some(r => r.dta_id !== exclude && (r.dta_qr_code === row.dta_qr_code ||
        (r.bra_id === row.bra_id && r.dta_number === row.dta_number)))) throw error('P2002');
  };
  const prisma = {
    branch: { findFirst: find(store.branches) },
    table_account: { findFirst: find(store.accounts) },
    dining_table: {
      findFirst: find(tables), findUnique: find(tables),
      async count({ where }) { return tables.filter(r => matches(r, where)).length; },
      async findMany({ where, select, orderBy, skip, take }) {
        const rows = tables.filter(r => matches(r, where));
        rows.sort((a, b) => {
          for (const clause of orderBy) {
            const [key, dir] = Object.entries(clause)[0];
            const cmp = a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0;
            if (cmp) return dir === 'asc' ? cmp : -cmp;
          }
          return 0;
        });
        return rows.slice(skip, skip + take).map(r => project(r, select));
      },
      async create({ data, select }) {
        store.attempts++;
        assert.equal(data.dta_status, undefined, 'database default must be respected');
        if (store.failNext) { const code = store.failNext; store.failNext = null; throw error(code); }
        if (store.collisions > 0) {
          store.collisions--;
          // A competing transaction already committed a row with this token.
          tables.push({ dta_id: Math.max(...tables.map(r => r.dta_id)) + 1, bra_id: 2,
            dta_number: 'collision-' + store.attempts, dta_qr_code: data.dta_qr_code, dta_mdel: 0, dta_status: 1, dta_capacity: null });
          throw error('P2002');
        }
        checkUnique(data);
        const row = { dta_status: 1, ...data, dta_capacity: data.dta_capacity ?? null, dta_id: Math.max(...tables.map(r => r.dta_id)) + 1 };
        tables.push(row); store.writes.push({ ...data });
        return project(row, select);
      },
      async update({ where, data, select }) {
        const row = tables.find(r => matches(r, where));
        if (!row) throw error('P2025');
        const changes = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
        checkUnique({ ...row, ...changes }, row.dta_id);
        Object.assign(row, changes); store.writes.push(changes);
        return project(row, select);
      },
    },
    async $transaction(operation, options) {
      assert.equal(options.isolationLevel, 'Serializable');
      return operation(prisma);
    },
  };
  // Capture actual Prisma arguments, so response-only filtering cannot hide an
  // accidental selection of the QR token.
  for (const [operation, implementation] of Object.entries(prisma.dining_table)) {
    prisma.dining_table[operation] = async args => {
      store.tableCalls.push({ operation, select: structuredClone(args.select) });
      return implementation(args);
    };
  }
  return { store, prisma };
}

test('Etapa 8 por HTTP con Prisma simulado', async t => {
  const { store, prisma } = fixture();
  class MockDatabaseModule {}
  Global()(MockDatabaseModule);
  Module({ providers: [{ provide: PrismaService, useValue: prisma }], exports: [PrismaService] })(MockDatabaseModule);
  class TestModule {}
  Module({ imports: [MockDatabaseModule, DiningTableModule] })(TestModule);
  const app = await NestFactory.create(TestModule, { logger: false, abortOnError: false });
  app.useGlobalPipes(createValidationPipe());
  await app.init();
  t.after(() => app.close());
  const request = (method, path, body) => inMemoryRequest(app, method, path, body);
  const get = path => request('GET', path);
  const create = (branch, body) => request('POST', '/branches/' + branch + '/tables', body);
  const patch = (id, body) => request('PATCH', '/tables/' + id, body);
  const del = id => request('DELETE', '/tables/' + id);
  const qr = id => get('/tables/qr/' + store.tables.find(r => r.dta_id === id).dta_qr_code);

  await t.test('consultas, aislamiento, filtros y paginación', async () => {
    const all = await get('/tables');
    assert.equal(all.status, 200);
    assert.deepEqual(all.body.meta, { page: 1, limit: 20, total: 8, totalPages: 1 });
    assert.deepEqual(all.body.data.map(r => r.dta_id), [1,2,3,4,6,9,10,11]);
    const scoped = await get('/branches/1/tables?limit=2&page=2&sortBy=dta_id&sortOrder=desc');
    assert.equal(scoped.body.meta.total, 7);
    assert.deepEqual(scoped.body.data.map(r => r.dta_id), [9,4]);
    assert.ok(scoped.body.data.every(r => r.bra_id === 1));
    assert.deepEqual((await get('/tables?branchId=1&dta_status=3&name=a')).body.data.map(r => r.dta_id), [3]);
    assert.equal((await get('/tables?branchId=2&name=absent')).body.meta.total, 0);
    for (const path of ['/tables?limit=101','/tables?page=0','/tables?sortBy=dta_qr_code','/tables?dta_status=5',
      '/tables?branchId=-1','/branches/1/tables?branchId=2','/tables/abc','/branches/0/tables','/tables?extra=1']) {
      assert.equal((await get(path)).status, 400, path);
    }
    for (const path of ['/tables/5','/tables/7','/tables/8','/tables/999','/branches/3/tables','/branches/4/tables','/branches/999/tables']) {
      assert.equal((await get(path)).status, 404, path);
    }
    assert.equal((await get('/tables/1')).body.dta_number, 'A1');
  });

  await t.test('creación, restricciones, QR único y capacidad opcional', async () => {
    const first = await create(1, { dta_number: 'Nueva', dta_capacity: 6 });
    assert.equal(first.status, 201);
    assert.equal(first.body.dta_status, 1);
    assert.equal(first.body.dta_capacity, 6);
    assert.match(first.body.dta_qr_code, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(store.tables.at(-1).dta_mdel, 0);
    assert.equal(store.tables.at(-1).dta_qr_code, first.body.dta_qr_code);
    const second = await create(2, { dta_number: 'Nueva' });
    assert.equal(second.status, 201);
    assert.equal(second.body.dta_capacity, null);
    assert.notEqual(first.body.dta_qr_code, second.body.dta_qr_code);
    const attempts = store.attempts;
    assert.equal((await create(1, { dta_number: 'Nueva' })).status, 409);
    assert.equal(store.attempts, attempts + 1);
    assert.equal((await create(1, { dta_number: 'A5' })).status, 409, 'unique includes deleted rows');
    for (const branch of [3,4,999]) assert.equal((await create(branch, { dta_number: 'X' })).status, 404);
    for (const body of [{}, { dta_number: ' ' }, { dta_number: 'x'.repeat(21) }, { dta_number: 5 },
      ...[0,-1,1.5,'4',2147483648].map(dta_capacity => ({ dta_number: 'X', dta_capacity })),
      ...['dta_id','bra_id','dta_qr_code','dta_mdel','dta_status'].map(key => ({ dta_number: 'X', [key]: 1 }))]) {
      assert.equal((await create(1, body)).status, 400, JSON.stringify(body));
    }
    const updated = await patch(first.body.dta_id, { dta_number: 'Modificada', dta_capacity: 8 });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.dta_capacity, 8);
    assert.equal(updated.body.dta_number, 'Modificada');
    assert.equal(Object.hasOwn(updated.body, 'dta_qr_code'), false);
    assert.equal(store.tables.find(r => r.dta_id === first.body.dta_id).dta_qr_code, first.body.dta_qr_code);
    const resolved = await get('/tables/qr/' + first.body.dta_qr_code);
    assert.equal(resolved.status, 200);
    assert.equal(resolved.body.table.dta_number, 'Modificada');
  });

  await t.test('colisión de token: reintento limitado y errores controlados', async () => {
    let attempts = store.attempts;
    store.collisions = 1;
    assert.equal((await create(1, { dta_number: 'Retry' })).status, 201);
    assert.equal(store.attempts, attempts + 2);
    attempts = store.attempts;
    store.collisions = 3;
    assert.equal((await create(1, { dta_number: 'Exhausted' })).status, 409);
    assert.equal(store.attempts, attempts + 3);
    attempts = store.attempts;
    store.failNext = 'P2003';
    assert.equal((await create(1, { dta_number: 'FK' })).status, 409);
    assert.equal(store.attempts, attempts + 1);
    store.failNext = 'P2034';
    assert.equal((await create(1, { dta_number: 'Concurrent' })).status, 409);
    store.failNext = 'P9999';
    const result = await create(1, { dta_number: 'Internal' });
    assert.equal(result.status, 500);
    assert.ok(!JSON.stringify(result.body).includes('internal secret'));
  });

  await t.test('actualización de estados y protección de campos', async () => {
    assert.equal((await patch(1, { dta_status: 3 })).body.dta_status, 3);
    assert.equal((await patch(1, { dta_status: 4 })).body.dta_status, 4);
    assert.equal((await patch(1, { dta_status: 1 })).body.dta_status, 1);
    assert.equal((await patch(2, { dta_status: 1 })).status, 409);
    assert.equal((await patch(9, { dta_status: 3 })).status, 409);
    assert.equal((await patch(2, { dta_capacity: 5 })).status, 200);
    assert.equal((await patch(1, { dta_capacity: null })).body.dta_capacity, null);
    for (const status of [0,2,5,'1',null]) assert.equal((await patch(1, { dta_status: status })).status, 400);
    for (const key of ['dta_qr_code','bra_id','dta_id','dta_mdel']) assert.equal((await patch(1, { [key]: 1 })).status, 400);
    for (const id of [5,7,8,999]) assert.equal((await patch(id, { dta_number: 'X' })).status, 404);
    assert.equal((await patch(1, { dta_number: 'A2' })).status, 409);
    assert.equal((await patch(1, { dta_capacity: -1 })).status, 400);
  });

  await t.test('resolución pública de QR para cuatro estados', async () => {
    const names = ['AVAILABLE','OCCUPIED','TEMPORARILY_UNAVAILABLE','OUT_OF_SERVICE'];
    for (let id = 1; id <= 4; id++) {
      const result = await qr(id);
      assert.equal(result.status, 200);
      assert.equal(result.headers.get('cache-control'), 'no-store');
      assert.deepEqual(result.body, { table: { dta_number: 'A' + id, dta_status: id, status: names[id-1] },
        branch: { bra_name: 'Centro' }, restaurant: { res_name: 'Centro', res_image: null }, canStartNewAccount: id === 1 });
    }
    assert.equal((await qr(9)).body.canStartNewAccount, false);
    for (const id of [5,7,8]) assert.equal((await qr(id)).status, 404);
    for (const value of ['bad', 'a'.repeat(121), 'a'.repeat(42) + '!', token()]) {
      const result = await get('/tables/qr/' + value);
      assert.equal(result.status, 404);
      assert.equal(result.body.message, 'Código QR no disponible');
    }
  });

  await t.test('eliminación lógica, cuentas y pedidos históricos', async () => {
    const before = structuredClone(store.tables);
    const branches = structuredClone(store.branches);
    const restaurants = structuredClone(store.restaurants);
    const accounts = structuredClone(store.accounts);
    const orders = structuredClone(store.orders);
    assert.equal((await del(1)).status, 204);
    assert.deepEqual(store.writes.at(-1), { dta_mdel: 9 });
    assert.deepEqual(store.tables, before.map(r => r.dta_id === 1 ? { ...r, dta_mdel: 9 } : r));
    for (const id of [2,9,10]) assert.equal((await del(id)).status, 409);
    store.accounts[3].tac_status = 1;
    assert.equal((await qr(11)).body.canStartNewAccount, false);
    assert.equal((await patch(11, { dta_status: 3 })).status, 409);
    assert.equal((await del(11)).status, 409);
    store.accounts[3].tac_status = 3;
    assert.equal((await del(11)).status, 204, 'closed account without orders remains linked');
    for (const id of [1,5,7,8,999]) assert.equal((await del(id)).status, 404);
    assert.equal((await qr(1)).status, 404);
    assert.deepEqual(store.branches, branches);
    assert.deepEqual(store.restaurants, restaurants);
    assert.deepEqual(store.accounts, accounts);
    assert.deepEqual(store.orders, orders);
  });

  await t.test('auditoría QR: selección mínima, contrato HTTP y conservación del token', async () => {
    const generalSelect = { dta_id: true, bra_id: true, dta_number: true, dta_capacity: true, dta_status: true };
    const checkCalls = async (operation, expected) => {
      const start = store.tableCalls.length;
      const result = await operation();
      assert.deepEqual(store.tableCalls.slice(start), expected);
      return result;
    };
    const assertGeneral = row => assert.deepEqual(Object.keys(row).sort(), Object.keys(generalSelect).sort());
    const created = await checkCalls(() => create(1, { dta_number: 'Audit QR', dta_capacity: 3 }), [
      { operation: 'create', select: { ...generalSelect, dta_qr_code: true } },
    ]);
    assert.equal(created.status, 201);
    const { dta_id: id, dta_qr_code: originalToken } = created.body;
    const stored = () => store.tables.find(r => r.dta_id === id);
    assert.match(originalToken, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(stored().dta_qr_code, originalToken);

    for (const path of ['/tables?name=Audit QR', '/branches/1/tables?name=Audit QR']) {
      const list = await checkCalls(() => get(path.replaceAll(' ', '%20')), [
        { operation: 'findMany', select: generalSelect },
        { operation: 'count', select: undefined },
      ]);
      assert.equal(list.status, 200);
      assert.equal(list.body.meta.total, 1);
      assert.equal(list.body.data[0].dta_id, id);
      list.body.data.forEach(assertGeneral);
    }
    const found = await checkCalls(() => get('/tables/' + id), [
      { operation: 'findFirst', select: generalSelect },
    ]);
    assert.equal(found.status, 200);
    assertGeneral(found.body);

    const updated = await checkCalls(() => patch(id, { dta_number: 'Audit updated', dta_capacity: 5, dta_status: 3 }), [
      { operation: 'findFirst', select: generalSelect },
      { operation: 'update', select: generalSelect },
    ]);
    assert.equal(updated.status, 200);
    assertGeneral(updated.body);
    assert.equal(updated.body.dta_number, 'Audit updated');
    assert.equal(updated.body.dta_capacity, 5);
    assert.equal(updated.body.dta_status, 3);
    assert.equal(stored().dta_qr_code, originalToken);
    assert.equal((await patch(id, { dta_qr_code: token() })).status, 400);
    assert.equal(stored().dta_qr_code, originalToken);

    const resolved = await checkCalls(() => get('/tables/qr/' + originalToken), [
      { operation: 'findUnique', select: {
        dta_number: true, dta_status: true,
        branch: { select: { bra_name: true, restaurant: { select: { res_name: true, res_image: true } } } },
        table_account: { where: { OR: [{ tac_status: { notIn: [3, 4] } }, { tac_closed_at: null }] }, take: 1, select: { tac_id: true } },
      } },
    ]);
    assert.equal(resolved.status, 200);
    assert.deepEqual(resolved.body, {
      table: { dta_number: 'Audit updated', dta_status: 3, status: 'TEMPORARILY_UNAVAILABLE' },
      branch: { bra_name: 'Centro' },
      restaurant: { res_name: 'Centro', res_image: null },
      canStartNewAccount: false,
    });
    assert.ok(!JSON.stringify(resolved.body).includes(originalToken));
    assert.equal((await patch(id, { dta_status: 1 })).status, 200);
    assert.equal(stored().dta_qr_code, originalToken);
    assert.equal((await qr(id)).body.canStartNewAccount, true);

    const removed = await checkCalls(() => del(id), [
      { operation: 'findFirst', select: generalSelect },
      { operation: 'update', select: { dta_id: true } },
    ]);
    assert.equal(removed.status, 204);
    assert.equal(removed.body, undefined);
    assert.equal(stored().dta_qr_code, originalToken);
    assert.equal((await get('/tables/qr/' + originalToken)).status, 404);
  });
});
