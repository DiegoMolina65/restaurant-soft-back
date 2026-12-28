require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Global, Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { Prisma } = require('../dist/generated/prisma/client');
const { PrismaService } = require('../dist/database/prisma.service');
const { RestaurantModule } = require('../dist/modules/restaurant/restaurant.module');
const { BranchModule } = require('../dist/modules/branch/branch.module');
const { createValidationPipe } = require('../dist/common/http/validation');

function createStore() {
  const store = {
    restaurants: [
      { res_id: 1, res_name: 'Centro', res_image: null, res_mdel: 0 },
      { res_id: 2, res_name: 'Cerrado', res_image: null, res_mdel: 9 },
      { res_id: 3, res_name: 'Norte', res_image: null, res_mdel: 0 },
    ],
    branches: [
      { bra_id: 1, res_id: 1, bra_name: 'Centro', bra_address: 'A', bra_phone: '1', bra_mdel: 0 },
      { bra_id: 2, res_id: 2, bra_name: 'Oculta', bra_address: 'B', bra_phone: '2', bra_mdel: 0 },
      { bra_id: 3, res_id: 1, bra_name: 'Eliminada', bra_address: 'C', bra_phone: '3', bra_mdel: 9 },
      { bra_id: 4, res_id: 3, bra_name: 'Norte', bra_address: 'D', bra_phone: '4', bra_mdel: 0 },
    ],
    writes: [],
    failNext: null,
  };
  const project = (row, select) => row && (select
    ? Object.fromEntries(Object.keys(select).filter(k => select[k]).map(k => [k, row[k]]))
    : { ...row });
  const matches = (row, where) => Object.entries(where || {}).every(([key, value]) => {
    if (key === 'restaurant') {
      const restaurant = store.restaurants.find(r => r.res_id === row.res_id);
      return restaurant && matches(restaurant, value);
    }
    if (value && typeof value === 'object' && 'contains' in value) {
      return String(row[key]).toLowerCase().includes(String(value.contains).toLowerCase());
    }
    return row[key] === value;
  });
  const knownError = code => new Prisma.PrismaClientKnownRequestError('mock', { code, clientVersion: '7' });
  const delegate = (table, id) => ({
    async findFirst({ where, select }) {
      return project(store[table].find(row => matches(row, where)), select) || null;
    },
    async count({ where }) {
      return store[table].filter(row => matches(row, where)).length;
    },
    async findMany({ where, select, orderBy, skip, take }) {
      const rows = store[table].filter(row => matches(row, where));
      rows.sort((a, b) => {
        for (const clause of orderBy || []) {
          const [key, direction] = Object.entries(clause)[0];
          const cmp = a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0;
          if (cmp) return direction === 'desc' ? -cmp : cmp;
        }
        return 0;
      });
      return rows.slice(skip || 0, (skip || 0) + take).map(row => project(row, select));
    },
    async create({ data, select }) {
      if (store.failNext) {
        const code = store.failNext;
        store.failNext = null;
        throw knownError(code);
      }
      const row = { ...data, [id]: Math.max(0, ...store[table].map(r => r[id])) + 1 };
      store[table].push(row);
      store.writes.push({ table, data: { ...data } });
      return project(row, select);
    },
    async update({ where, data, select }) {
      const row = store[table].find(row => matches(row, where));
      if (!row) throw knownError('P2025');
      const changes = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
      Object.assign(row, changes);
      store.writes.push({ table, data: changes });
      return project(row, select);
    },
  });
  return { store, prisma: { restaurant: delegate('restaurants', 'res_id'), branch: delegate('branches', 'bra_id') } };
}

test('Restaurant y Branch mediante HTTP con Prisma simulado', async t => {
  const fixture = createStore();
  class MockDatabaseModule {}
  Global()(MockDatabaseModule);
  Module({
    providers: [{ provide: PrismaService, useValue: fixture.prisma }],
    exports: [PrismaService],
  })(MockDatabaseModule);
  class TestModule {}
  Module({ imports: [MockDatabaseModule, RestaurantModule, BranchModule] })(TestModule);
  const app = await NestFactory.create(TestModule, { logger: false, abortOnError: false });
  app.useGlobalPipes(createValidationPipe());
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = await app.getUrl();
  async function request(method, path, body) {
    const response = await fetch(base + path, {
      method,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : undefined };
  }
  const { store } = fixture;

  await t.test('crear restaurante activo y validar campos internos', async () => {
    const result = await request('POST', '/restaurants', { res_name: 'Sur', res_image: null });
    assert.equal(result.status, 201);
    assert.equal(store.restaurants.at(-1).res_mdel, 0);
    assert.equal((await request('POST', '/restaurants', { res_name: 'X', res_mdel: 9 })).status, 400);
    assert.equal((await request('POST', '/restaurants', { res_name: 'x'.repeat(121) })).status, 400);
    assert.equal((await request('POST', '/restaurants', {})).status, 400);
  });
  await t.test('listar, filtrar, ordenar y paginar restaurantes activos', async () => {
    const result = await request('GET', '/restaurants?page=1&limit=2&sortBy=res_name&sortOrder=asc');
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.meta, { page: 1, limit: 2, total: 3, totalPages: 2 });
    assert.deepEqual(result.body.data.map(r => r.res_name), ['Centro', 'Norte']);
    assert.equal((await request('GET', '/restaurants?name=centro')).body.meta.total, 1);
    assert.equal((await request('GET', '/restaurants?limit=101')).status, 400);
    assert.equal((await request('GET', '/restaurants?page=0')).status, 400);
    assert.equal((await request('GET', '/restaurants?sortBy=res_mdel')).status, 400);
  });
  await t.test('consultar, actualizar y eliminar lógicamente restaurante sin tocar sucursales', async () => {
    assert.equal((await request('GET', '/restaurants/1')).status, 200);
    assert.equal((await request('GET', '/restaurants/2')).status, 404);
    assert.equal((await request('GET', '/restaurants/abc')).status, 400);
    assert.equal((await request('PATCH', '/restaurants/1', { res_name: 'Centro actualizado' })).status, 200);
    assert.equal((await request('PATCH', '/restaurants/1', { res_id: 10 })).status, 400);
    assert.equal((await request('PATCH', '/restaurants/2', { res_name: 'X' })).status, 404);
    const branches = structuredClone(store.branches);
    assert.equal((await request('DELETE', '/restaurants/1')).status, 204);
    assert.equal(store.restaurants.find(r => r.res_id === 1).res_mdel, 9);
    assert.deepEqual(store.branches, branches);
    assert.equal((await request('GET', '/branches/1')).status, 404);
    assert.equal((await request('DELETE', '/restaurants/1')).status, 404);
    store.restaurants.find(r => r.res_id === 1).res_mdel = 0;
    assert.equal((await request('GET', '/branches/1')).status, 200);
  });
  await t.test('crear sucursal solo para restaurante activo', async () => {
    const body = { bra_name: 'Nueva', bra_address: 'Calle', bra_phone: '123' };
    const result = await request('POST', '/restaurants/1/branches', body);
    assert.equal(result.status, 201);
    assert.equal(result.body.res_id, 1);
    assert.equal(store.branches.at(-1).bra_mdel, 0);
    assert.equal((await request('POST', '/restaurants/2/branches', body)).status, 404);
    assert.equal((await request('POST', '/restaurants/999/branches', body)).status, 404);
    assert.equal((await request('POST', '/restaurants/1/branches', { ...body, res_id: 3 })).status, 400);
    assert.equal((await request('POST', '/restaurants/1/branches', { ...body, bra_phone: 'x'.repeat(31) })).status, 400);
  });
  await t.test('consultas de sucursales respetan ambos estados y el restaurante', async () => {
    const all = await request('GET', '/branches?limit=2&sortBy=bra_id');
    assert.equal(all.status, 200);
    assert.equal(all.body.meta.total, 3);
    assert.ok(all.body.data.every(b => b.res_id !== 2 && b.bra_id !== 3));
    const scoped = await request('GET', '/restaurants/1/branches?limit=1&page=2');
    assert.equal(scoped.status, 200);
    assert.equal(scoped.body.meta.total, 2);
    assert.ok(scoped.body.data.every(b => b.res_id === 1));
    assert.equal((await request('GET', '/restaurants/2/branches')).status, 404);
    assert.equal((await request('GET', '/restaurants/1/branches?restaurantId=3')).status, 400);
    assert.equal((await request('GET', '/branches?restaurantId=3')).body.meta.total, 1);
    assert.equal((await request('GET', '/branches/2')).status, 404);
    assert.equal((await request('GET', '/branches/3')).status, 404);
    assert.equal((await request('GET', '/branches/1')).status, 200);
    assert.equal((await request('GET', '/branches?sortBy=res_id')).status, 400);
  });
  await t.test('actualizar y eliminar sucursal sin modificar otros registros', async () => {
    assert.equal((await request('PATCH', '/branches/1', { bra_phone: '555' })).status, 200);
    assert.equal((await request('PATCH', '/branches/1', { res_id: 3 })).status, 400);
    assert.equal((await request('PATCH', '/branches/2', { bra_name: 'X' })).status, 404);
    const others = structuredClone(store.branches.filter(b => b.bra_id !== 1));
    const restaurants = structuredClone(store.restaurants);
    assert.equal((await request('DELETE', '/branches/1')).status, 204);
    assert.equal(store.branches.find(b => b.bra_id === 1).bra_mdel, 9);
    assert.deepEqual(store.branches.filter(b => b.bra_id !== 1), others);
    assert.deepEqual(store.restaurants, restaurants);
    assert.equal((await request('DELETE', '/branches/2')).status, 404);
  });
  await t.test('traduce conflictos Prisma sin exponer detalles', async () => {
    store.failNext = 'P2002';
    const result = await request('POST', '/restaurants', { res_name: 'Conflicto' });
    assert.equal(result.status, 409);
    assert.ok(!JSON.stringify(result.body).includes('P2002'));
  });
});
