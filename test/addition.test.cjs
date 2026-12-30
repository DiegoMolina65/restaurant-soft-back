const { fixture, token } = require('./catalog.test.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Global, Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { PrismaService } = require('../dist/database/prisma.service');
const { ProductModule } = require('../dist/modules/product/product.module');
const { AdditionModule } = require('../dist/modules/addition/addition.module');
const { createValidationPipe } = require('../dist/common/http/validation');
const { inMemoryRequest } = require('./in-memory-request.cjs');

test('Etapa 11: adicionales y contexto compartido por HTTP', async t => {
  const { state, reset, prisma } = fixture();
  class Database {}
  Global()(Database);
  Module({ providers: [{provide: PrismaService, useValue: prisma}], exports: [PrismaService] })(Database);
  class Root {}
  Module({imports: [Database, ProductModule, AdditionModule]})(Root);
  const app = await NestFactory.create(Root, { logger: false, abortOnError: false });
  app.useGlobalPipes(createValidationPipe());
  await app.init();
  t.after(() => app.close());

  const base = (id=1,r=1) => '/restaurants/'+r+'/products/'+id+'/additions';
  const detail = base()+'/1';
  const menu = (id=1,p=1) => '/tables/qr/'+token(id)+'/menu/products/'+p;
  const request = (method,url,body) => inMemoryRequest(app,method,url,body);
  const check = async (status, method, url, body) => {
    const res = await request(method,url,body);
    assert.equal(res.status,status,method+' '+url+' '+JSON.stringify(res.body));
    return res;
  };
  const post = (status,body,url=base()) => check(status,'POST',url,body);
  const sample = {add_name:'Carne',add_price:'5'};
  const scenario = (name, fn) => t.test(name, async () => { reset(); await fn(); });

  await scenario('creación, límites y unicidad por producto', async () => {
    const res = await post(201,{add_name:'  Carne ',add_price:'0.01'});
    assert.deepEqual(res.body,{add_id:2,pro_id:1,add_name:'Carne',add_price:'0.01'});
    await post(201,{add_name:'A'.repeat(120),add_price:'99999999.99'});
    await post(409,{...sample,add_name:' cARne '});
    await post(201,sample,base(2));
    await post(201,{...sample,add_name:'C%ne'});
    await post(409,{...sample,add_name:'C%ne'});
  });
  await scenario('rechazo de importes, campos protegidos, nombres y parámetros inválidos', async () => {
    for (const add_price of ['0','00.00','0.0','-1','1e3','1.111','100000000',' 5','5 ','5 Bs','1,00',1,null,undefined])
      await post(400,{...sample,add_price});
    for (const add_name of ['', '  ', null, undefined, 7, 'x'.repeat(121)]) await post(400,{...sample,add_name});
    for (const key of ['add_id','pro_id','res_id','cat_id','add_mdel']) await post(400,{...sample,[key]:1});
    for (const q of ['limit=101','page=0','minPrice=3&maxPrice=1','sortBy=pro_id','sortOrder=no','secret=1'])
      await check(400,'GET',base()+'?'+q);
    for (const id of [0,-1,2147483648,'abc']) await check(400,'GET',base(id));
  });
  await scenario('pertenencia, padres inactivos y lista vacía', async () => {
    for (const url of [base(1,2),base(4),base(5),base(6),base(7,3),base(8),base(99)]) {
      await post(404,sample,url);
      await check(404,'GET',url);
    }
    assert.deepEqual((await check(200,'GET',base(2))).body.data,[]);
    for (const url of [base(2)+'/1',base(1,2)+'/1',base()+'/99']) {
      await check(404,'GET',url);
      await check(404,'PATCH',url,sample);
      await check(404,'DELETE',url);
    }
  });
  await scenario('paginación, búsqueda, filtros inclusivos y desempate', async () => {
    await post(201,sample);
    await post(201,{...sample,add_name:'Tocino'});
    const res = await check(200,'GET',base()+'?minPrice=0&maxPrice=5&sortBy=add_price&sortOrder=desc&limit=1&page=2');
    assert.deepEqual(res.body.meta,{page:2,limit:1,total:3,totalPages:3});
    assert.equal(res.body.data[0].add_id,3);
    assert.equal((await check(200,'GET',base()+'?name=arN&minPrice=5')).body.data[0].add_name,'Carne');
    assert.equal((await check(200,'GET',detail)).body.pro_id,1);
  });
  await scenario('actualización, baja sin cascadas y reutilización del nombre', async () => {
    const parents = structuredClone([state.data.product,state.data.category]);
    await post(201,sample);
    for (const body of [{},{pro_id:2},{add_price:'0.00'},{add_name:null},{add_price:null}])
      await check(400,'PATCH',detail,body);
    await check(409,'PATCH',detail,{add_name:'CARNE'});
    await check(200,'PATCH',detail,{add_name:'Doble'});
    await check(200,'PATCH',detail,{add_name:'Extra',add_price:'3.50'});
    await check(204,'DELETE',detail);
    assert.equal(state.data.addition[0].add_mdel,9);
    await check(404,'DELETE',detail);
    await check(404,'GET',detail);
    assert.equal((await check(200,'GET',base())).body.meta.total,1);
    await post(201,{...sample,add_name:'Extra'});
    assert.deepEqual([state.data.product,state.data.category],parents);
  });
  await scenario('historial de adicionales y rechazo atómico', async () => {
    state.data.order_detail_addition.push({oda_id:1,ord_id:1,add_id:1,oda_mdel:9,oda_applied_price:'1.50'});
    const before = structuredClone(state.data);
    await check(409,'PATCH',detail,sample);
    await check(409,'DELETE',detail);
    assert.deepEqual(state.data,before);
    const res=await check(200,'PATCH',detail,{add_name:' Queso ',add_price:'7'});
    assert.equal(res.body.add_price,'7.00');
    assert.deepEqual(state.data.order_detail_addition,before.order_detail_addition);
    assert.deepEqual(state.data.order_detail,before.order_detail);
  });
  await scenario('menú público sin exposición ni escrituras', async () => {
    const before=structuredClone(state.data);
    const url=menu()+'/additions';
    const res=await check(200,'GET',url+'?name=QUE');
    assert.deepEqual(res.body.data,[{add_id:1,add_name:'Queso',add_price:'2.00'}]);
    assert.equal(res.headers.get('cache-control'),'no-store');
    for (const q of ['res_id=2','sortBy=add_price','minPrice=1']) await check(400,'GET',url+'?'+q);
    for (const p of [4,5,6]) await check(404,'GET',menu(1,p)+'/additions');
    assert.deepEqual(state.data,before);
    state.data.addition[0].add_mdel=9;
    assert.deepEqual((await check(200,'GET',url)).body.data,[]);
    assert.ok(state.calls.every(c=>['tx','findFirst','findMany','findUnique','count'].includes(c.operation)));
  });
  await scenario('paridad con el menú de productos para QR, mesa y cuenta', async () => {
    const both=async (path,status)=>{
      await check(status,'GET',path);
      await check(status,'GET',path+'/additions');
    };
    await both(menu().replace(token(1),'bad'),404);
    for(const [id,status] of [[1,200],[2,409],[3,409],[4,404],[5,404],[6,409],[7,409],[8,409],[9,404],[10,404],[99,404]])
      await both(menu(id),status);
    state.data.dining_table[0].dta_status=4;
    await both(menu(),409);
    for(const change of [{tac_status:4},{tac_status:8},{tac_mdel:9},{tac_closed_at:new Date()},
      {tac_opened_at:null},{tac_opened_at:new Date(Date.now()+60000)}]) {
      reset(); Object.assign(state.data.table_account[0],change); await both(menu(),409);
    }
    reset(); state.data.table_account.push({...state.data.table_account[0],tac_id:99,tac_status:3,tac_closed_at:new Date()});
    await both(menu(),200);
    state.data.table_account=[];
    await both(menu(),409);
  });
  await scenario('duplicados simultáneos, conflictos simulados, rollback y errores privados', async () => {
    const pair=await Promise.all([request('POST',base(),sample),request('POST',base(),sample)]);
    assert.deepEqual(pair.map(r=>r.status).sort(),[201,409]);
    const before=structuredClone(state.data);
    for(const method of ['PATCH','DELETE']) {
      state.failure={operation:'addition.updateMany',code:'P2034'};
      await check(409,method,detail,method==='PATCH'?{add_price:'3'}:undefined);
    }
    // Fail the second read, after the price update on the transactional draft.
    const transaction=prisma.$transaction;
    prisma.$transaction=(op,options)=>transaction(async db=>{
      const update=db.addition.updateMany;
      db.addition.updateMany=async args=>{
        const result=await update(args);
        state.failure={operation:'addition.findFirst',code:'P2034'};
        return result;
      };
      return op(db);
    },options);
    try { await check(409,'PATCH',detail,{add_price:'25'}); }
    finally { prisma.$transaction=transaction; }
    assert.deepEqual(state.data,before);
    state.failure={operation:'addition.findFirst',code:'P9999'};
    const res=await check(500,'GET',detail);
    assert.ok(!JSON.stringify(res.body).includes('private SQL'));
    assert.deepEqual(state.data,before);
  });
});
