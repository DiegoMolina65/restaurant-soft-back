require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Global, Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { Prisma } = require('../dist/generated/prisma/client');
const { PrismaService } = require('../dist/database/prisma.service');
const { TableAccountModule } = require('../dist/modules/table-account/table-account.module');
const { DiningTableModule } = require('../dist/modules/dining-table/dining-table.module');
const { TableAccountClock } = require('../dist/modules/table-account/table-account-clock');
const { reviewConfiguration } = require('../dist/config/table-account.config');
const { createValidationPipe } = require('../dist/common/http/validation');
const { inMemoryRequest } = require('./in-memory-request.cjs');

const base = new Date('2026-12-28T12:00:00Z');
const at = minutes => new Date(+base + minutes * 60000);
const token = id => String(id).padStart(43, 'a');
const account = (id, table, extras = {}) => ({ tac_id: id, dta_id: table, tac_status: 1,
  tac_mdel: 0, tac_total: 0, tac_subtotal: 0, tac_opened_at: base, tac_closed_at: null, ...extras });
const table = (id, status = 1, branch = 1, del = 0) => ({ dta_id: id, dta_status: status,
  dta_mdel: del, dta_number: 'M' + id, dta_qr_code: token(id), bra_id: branch });
function fixture() {
  const data = () => ({ tables: [table(1), table(2), table(3,3), table(4,4), table(5,1,1,9),
      table(6,1,2), table(7,1,3), table(8,1,4)], accounts: [], orders: [],
    branches: [{bra_id:1,res_id:1,bra_mdel:0,bra_name:'A'}, {bra_id:2,res_id:1,bra_mdel:0,bra_name:'B'},
      {bra_id:3,res_id:1,bra_mdel:9}, {bra_id:4,res_id:2,bra_mdel:0}],
    restaurants: [{res_id:1,res_mdel:0,res_name:'R',res_image:null},{res_id:2,res_mdel:9}] });
  const state = { data: data(), now: base, failure: null, calls: [] };
  const reset = () => Object.assign(state, { data: data(), now: base, failure: null, calls: [] });
  const error = code => new Prisma.PrismaClientKnownRequestError('private', {code,clientVersion:'7'});
  const delegates = get => {
    const related = (row, key) => {
      const db = get();
      switch(key) {
        case 'branch': return db.branches.find(r => r.bra_id === row.bra_id);
        case 'restaurant': return db.restaurants.find(r => r.res_id === row.res_id);
        case 'dining_table': return db.tables.find(r => r.dta_id === row.dta_id);
        case 'table_account': return db.accounts.filter(r => r.dta_id === row.dta_id);
        case 'customer_order': return db.orders.filter(r => r.tac_id === row.tac_id);
      }
    };
    const matches = (row, where = {}) => !!row && Object.entries(where).every(([key,v]) => {
      if (key === 'OR') return v.some(w => matches(row,w));
      if (key === 'AND') return v.every(w => matches(row,w));
      const rel = related(row,key);
      if (Array.isArray(rel)) {
        if ('none' in v) return !rel.some(r => matches(r,v.none));
        if ('some' in v) return rel.some(r => matches(r,v.some));
      }
      if (rel) return matches(rel,v);
      if (v && typeof v === 'object' && 'notIn' in v) return !v.notIn.includes(row[key]);
      if (v && typeof v === 'object' && 'lte' in v) return row[key] != null && row[key] <= v.lte;
      return row[key] === v;
    });
    const project = (row, select) => row ? Object.fromEntries(Object.entries(select).map(([k,s]) => {
      if (s === true) return [k, ['tac_total','tac_subtotal'].includes(k) ? new Prisma.Decimal(row[k]) : row[k]];
      const rel = related(row,k);
      return [k, Array.isArray(rel) ? rel.filter(r=>matches(r,s.where)).slice(0,s.take).map(r=>project(r,s.select)) : project(rel,s.select)];
    })) : null;
    const list = (name, args) => {
      const {where,orderBy=[],skip=0,take,select} = args;
      const rows = get()[name].filter(r=>matches(r,where));
      rows.sort((a,b)=>{for(const clause of orderBy){const [key,dir]=Object.entries(clause)[0];
        const cmp=a[key]<b[key]?-1:a[key]>b[key]?1:0; if(cmp)return dir==='asc'?cmp:-cmp;}return 0;});
      return rows.slice(skip,take===undefined?undefined:skip+take).map(r=>project(r,select));
    };
    const find = name => async args => project(get()[name].find(r=>matches(r,args.where)),args.select);
    const update = name => async ({where,data}) => {
      if (state.failure === 'release' && name === 'tables' && data.dta_status === 1) { state.failure=null; return {count:0}; }
      const rows=get()[name].filter(r=>matches(r,where)); rows.forEach(r=>Object.assign(r,data));
      state.calls.push(['write',name]); return {count:rows.length};
    };
    return {
      branch:{findFirst:find('branches')},
      dining_table:{findFirst:find('tables'),findUnique:find('tables'),updateMany:update('tables')},
      table_account:{findFirst:find('accounts'),findMany:async a=>list('accounts',a),
        count:async ({where})=>get().accounts.filter(r=>matches(r,where)).length,
        updateMany:update('accounts'),
        create:async ({data,select})=>{
          if(state.failure){const code=state.failure;state.failure=null;throw error(code);}
          const row={...data,tac_id:Math.max(0,...get().accounts.map(r=>r.tac_id))+1,
            tac_total:Number(data.tac_total),tac_subtotal:Number(data.tac_subtotal)};
          get().accounts.push(row);state.calls.push(['write','accounts']);return project(row,select);
        },
        groupBy:async ({where,by,having})=>{
          assert.deepEqual(by,['dta_id']);assert.deepEqual(having,{dta_id:{_count:{gt:1}}});
          const counts=new Map();for(const r of get().accounts.filter(r=>matches(r,where)))counts.set(r.dta_id,(counts.get(r.dta_id)||0)+1);
          return [...counts].filter(([,n])=>n>1).map(([dta_id])=>({dta_id}));
        }
      }
    };
  };
  // The queue models serialization, and the copy models transactional rollback;
  // it is not a substitute for concurrency tests on a real PostgreSQL instance.
  let queue = Promise.resolve();
  const prisma={...delegates(()=>state.data),$transaction(operation,options){
    assert.ok(['Serializable','RepeatableRead'].includes(options.isolationLevel));
    const task=queue.then(async()=>{const draft=structuredClone(state.data);state.calls.push(['tx',options.isolationLevel]);
      const result=await operation(delegates(()=>draft));state.data=draft;return result;});
    queue=task.catch(()=>{});return task;
  }};
  return {state,reset,prisma};
}

test('Etapa 9 por HTTP con transacciones simuladas y reloj controlado', async t=>{
  const {state,reset,prisma}=fixture();
  class MockDb{}; Global()(MockDb);Module({providers:[{provide:PrismaService,useValue:prisma}],exports:[PrismaService]})(MockDb);
  class TestModule{};Module({imports:[MockDb,TableAccountModule,DiningTableModule]})(TestModule);
  const app=await NestFactory.create(TestModule,{logger:false,abortOnError:false});
  app.get(TableAccountClock).now=()=>new Date(state.now);
  app.useGlobalPipes(createValidationPipe());await app.init();t.after(()=>app.close());
  const request=(m,p,b)=>inMemoryRequest(app,m,p,b);
  const path=id=>'/tables/qr/'+token(id)+'/accounts';
  const open=(id,b)=>request('POST',path(id),b);
  const current=id=>request('GET',path(id)+'/current');
  const action=(id,a,b)=>request('PATCH','/table-accounts/'+id+'/'+a,b);
  const get=p=>request('GET',p);
  const alerts=(suffix='',branch=1)=>get('/branches/'+branch+'/table-account-alerts'+suffix);
  const active={exists:true,status:'ACTIVE',canReceiveOrders:true};
  const cxc={exists:true,status:'ACCOUNTS_RECEIVABLE',canReceiveOrders:false};
  const seed=(rows,tables)=>{state.data.accounts=rows;state.data.tables=tables;};

  await t.test('QR read-only, apertura explicita y respuesta minima',async()=>{
    reset();const before=structuredClone(state.data);
    assert.equal((await get('/tables/qr/'+token(1))).body.canStartNewAccount,true);
    assert.equal((await current(1)).status,404);assert.deepEqual(state.data,before);
    const created=await open(1,{});assert.equal(created.status,201);assert.deepEqual(created.body,active);
    assert.equal(created.headers.get('cache-control'),'no-store');
    assert.deepEqual(state.data.accounts,[account(1,1)]);assert.equal(state.data.tables[0].dta_status,2);
    assert.equal((await get('/tables/qr/'+token(1))).body.canStartNewAccount,false);
    assert.deepEqual((await current(1)).body,active);assert.equal((await open(1)).status,409);
    assert.equal(state.data.tables[0].dta_qr_code,token(1));
  });
  await t.test('validacion de QR, relaciones, estado y parametros',async()=>{
    reset();for(const id of [3,4])assert.equal((await open(id)).status,409);
    for(const id of [5,7,8,99]){assert.equal((await open(id)).status,404);assert.equal((await current(id)).status,404);}
    assert.equal((await request('POST','/tables/qr/bad/accounts')).status,404);
    for(const body of [{tac_total:50},{tac_status:2},{dta_id:2},[],null]) assert.equal((await open(1,body)).status,400);
    for(const url of ['/tables/0/accounts','/table-accounts/no','/tables/1/accounts?limit=101','/tables/1/accounts?tac_status=5','/tables/1/accounts?sortBy=dta_qr_code','/branches/1/table-account-alerts?extra=1'])assert.equal((await get(url)).status,400,url);
    for(const url of ['/tables/5/accounts','/tables/99/accounts','/table-accounts/99','/branches/3/table-account-alerts','/branches/4/table-account-alerts'])assert.equal((await get(url)).status,404,url);
    assert.equal(state.data.accounts.length,0);
  });
  await t.test('concurrencia simulada y rollback de apertura',async()=>{
    reset();const before=structuredClone(state.data);state.failure='P2003';assert.equal((await open(1)).status,409);assert.deepEqual(state.data,before);
    state.failure='P2034';assert.equal((await open(1)).status,409);assert.deepEqual(state.data,before);
    const results=await Promise.all([open(1),open(1)]);assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    assert.equal(state.data.accounts.length,1);assert.equal(state.data.tables[0].dta_status,2);
  });
  await t.test('ACTIVE a CXC a CLOSED, historial y reapertura como nueva cuenta',async()=>{
    reset();await open(1);state.now=at(4);state.data.accounts[0].tac_total=100;state.data.accounts[0].tac_subtotal=100;
    state.data.orders.push({cus_id:1,tac_id:1,cus_mdel:0});
    assert.equal((await action(1,'close')).status,409);assert.equal((await action(1,'cancel')).status,409);
    assert.equal((await action(1,'receivable',{tac_status:2})).status,400);
    assert.equal((await action(1,'receivable')).body.tac_status,2);assert.equal(state.data.tables[0].dta_status,2);
    assert.equal(state.data.accounts[0].tac_closed_at,null);assert.deepEqual((await current(1)).body,cxc);
    assert.equal((await open(1)).status,409);assert.equal((await action(1,'cancel')).status,409);assert.equal((await action(1,'receivable')).status,409);
    state.now=at(10);const closed=await action(1,'close');assert.equal(closed.status,200);assert.equal(closed.body.tac_status,3);
    assert.equal(closed.body.tac_total,'100');assert.equal(closed.body.tac_closed_at,at(10).toISOString());
    assert.equal(state.data.tables[0].dta_status,1);assert.equal((await current(1)).status,404);assert.equal((await action(1,'close')).status,409);
    assert.equal((await open(1)).status,201);assert.equal(state.data.accounts.length,2);
    const list=await get('/tables/1/accounts?limit=1&sortBy=tac_id&sortOrder=desc');assert.deepEqual(list.body.meta,{page:1,limit:1,total:2,totalPages:2});assert.equal(list.body.data[0].tac_id,2);
    assert.deepEqual((await get('/tables/1/accounts?tac_status=3')).body.data,[closed.body]);
    assert.deepEqual((await get('/table-accounts/1')).body,closed.body);
    assert.deepEqual(Object.keys(closed.body).sort(),['dta_id','tac_closed_at','tac_id','tac_opened_at','tac_status','tac_subtotal','tac_total'].sort());
  });
  await t.test('cierre y anulacion vacios; pedidos borrados y saldos bloquean; rollback',async()=>{
    reset();await open(1);await open(2);state.now=at(30);
    state.data.orders.push({cus_id:1,tac_id:1,cus_mdel:9});assert.equal((await action(1,'close')).status,409);assert.equal((await action(1,'cancel')).status,409);
    state.data.orders=[];state.data.accounts[0].tac_subtotal=1;assert.equal((await action(1,'close')).status,409);state.data.accounts[0].tac_subtotal=0;
    const before=structuredClone(state.data);state.failure='release';assert.equal((await action(1,'close')).status,409);assert.deepEqual(state.data,before);
    assert.equal((await action(1,'close')).body.tac_status,3);assert.equal((await action(2,'cancel')).body.tac_status,4);
    assert.ok(state.data.tables.slice(0,2).every(r=>r.dta_status===1));assert.equal((await action(2,'receive')).status,404);assert.equal((await action(2,'receivable')).status,409);
  });
  await t.test('inconsistencias historicas bloquean apertura y transiciones',async()=>{
    for(const extras of [{tac_status:7},{tac_status:1,tac_closed_at:base},{tac_status:3},{tac_mdel:9},{tac_opened_at:at(1)},{tac_opened_at:null}]){
      reset();seed([account(1,1,extras)],[table(1,2)]);assert.equal((await current(1)).status,409);assert.equal((await open(1)).status,409);
      assert.equal((await action(1,'receivable')).status,extras.tac_mdel===9?404:409);
      state.data.tables[0].dta_status=1;assert.equal((await open(1)).status,409);assert.equal((await get('/tables/qr/'+token(1))).body.canStartNewAccount,false);
    }
    reset();seed([account(1,1),account(2,1)],[table(1,2)]);assert.equal((await current(1)).status,409);assert.equal((await action(1,'close')).status,409);
    reset();state.data.tables[0].dta_status=2;assert.equal((await current(1)).status,409);
  });
  await t.test('alertas en limites exactos y sin escrituras ni cierre automatico',async()=>{
    reset();await open(1);const before=structuredClone(state.data);const writes=state.calls.filter(c=>c[0]==='write').length;
    state.now=new Date(+at(20)-1);assert.equal((await alerts()).body.meta.total,0);
    state.now=at(20);const a=(await alerts()).body.data[0];assert.deepEqual(a,{alertKey:'table-account-1-preventive',accountId:1,tableId:1,tableNumber:'M1',openedAt:base.toISOString(),elapsedMinutes:20,reviewMinutes:30,alertType:'PREVENTIVE_REVIEW',alertStartsAt:at(20).toISOString(),requiresManualReview:true});
    state.now=new Date(+at(30)-1);assert.equal((await alerts()).body.data[0].alertKey,a.alertKey);
    state.now=at(30);const priority=(await alerts()).body.data[0];assert.equal(priority.alertType,'PRIORITY_REVIEW');assert.equal(priority.alertStartsAt,at(30).toISOString());assert.notEqual(priority.alertKey,a.alertKey);
    state.now=at(120);assert.equal((await alerts()).body.data[0].alertKey,priority.alertKey);assert.deepEqual(state.data,before);
    assert.equal(state.calls.filter(c=>c[0]==='write').length,writes);assert.deepEqual((await current(1)).body,active);
  });
  await t.test('alertas: sucursal, paginacion y exclusion de pedidos e inconsistencias',async()=>{
    reset();state.now=at(40);const tables=Array.from({length:14},(_,i)=>table(i+1,2,i===2?2:1,i===13?9:0));
    seed(tables.map(r=>account(r.dta_id,r.dta_id)),tables);
    Object.assign(state.data.accounts[1],{tac_opened_at:at(5)});
    Object.assign(state.data.accounts[3],{tac_status:2});Object.assign(state.data.accounts[4],{tac_status:3,tac_closed_at:at(1)});
    Object.assign(state.data.accounts[5],{tac_mdel:9});Object.assign(state.data.accounts[6],{tac_total:1});
    Object.assign(state.data.accounts[7],{tac_opened_at:at(50)});Object.assign(state.data.accounts[8],{tac_opened_at:null});
    state.data.orders.push({cus_id:1,tac_id:10,cus_mdel:9});state.data.accounts.push(account(15,11,{tac_status:7}));
    state.data.tables[11].dta_status=1;Object.assign(state.data.accounts[12],{tac_closed_at:base});
    const page=await alerts('?limit=1&sortOrder=desc');assert.equal(page.status,200);assert.equal(page.body.meta.total,2);assert.equal(page.body.data[0].accountId,2);
    assert.equal((await alerts('?limit=1&page=2&sortOrder=desc')).body.data[0].accountId,1);
    assert.deepEqual((await alerts('',2)).body.data.map(a=>a.accountId),[3]);
  });
});

test('Configuracion de revision validada',()=>{
  assert.deepEqual(reviewConfiguration(),{reviewMinutes:30,advanceMinutes:10});
  assert.deepEqual(reviewConfiguration(45,15),{reviewMinutes:45,advanceMinutes:15});
  for(const args of [[0,10],[30,30],[30,31],[30,0],[NaN,10],[30,1.5]])assert.throws(()=>reviewConfiguration(...args));
});
