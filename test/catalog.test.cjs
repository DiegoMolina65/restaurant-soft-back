require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Global, Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { Prisma } = require('../dist/generated/prisma/client');
const { PrismaService } = require('../dist/database/prisma.service');
const { CategoryModule } = require('../dist/modules/category/category.module');
const { ProductModule } = require('../dist/modules/product/product.module');
const { TableAccountModule } = require('../dist/modules/table-account/table-account.module');
const { TableAccountClock } = require('../dist/modules/table-account/table-account-clock');
const { createValidationPipe } = require('../dist/common/http/validation');
const { inMemoryRequest } = require('./in-memory-request.cjs');

const now = new Date();
const token = id => String(id).padStart(43, 'a');
const category = (cat_id,res_id,cat_name,cat_display_order,cat_mdel=0) => ({cat_id,res_id,cat_name,cat_display_order,cat_mdel,cat_description:null});
const product = (pro_id,cat_id,pro_name,pro_price,pro_mdel=0) => ({pro_id,cat_id,pro_name,pro_price,pro_mdel,
  pro_short_description:'Descripción',pro_image:'https://example.com/menu.jpg',pro_long_description:'Detalle',pro_preparation_time:'10 min',pro_servings:'1 persona'});
const account = (tac_id,dta_id,tac_status=1,extras={}) => ({tac_id,dta_id,tac_status,tac_mdel:0,tac_opened_at:new Date(+now-600000),tac_closed_at:null,tac_total:'0.00',tac_subtotal:'0.00',...extras});
const table = (dta_id,bra_id,dta_status=2,dta_mdel=0) => ({dta_id,bra_id,dta_status,dta_mdel,dta_qr_code:token(dta_id)});
const sampleProduct = {pro_name:'Nuevo',pro_short_description:'Descripción',pro_image:'https://example.com/nuevo.jpg',pro_price:'12.50'};

function fixture() {
  const initial = () => ({
    restaurant:[{res_id:1,res_mdel:0},{res_id:2,res_mdel:0},{res_id:3,res_mdel:9},{res_id:4,res_mdel:null}],
    branch:[{bra_id:1,res_id:1,bra_mdel:0},{bra_id:2,res_id:2,bra_mdel:0},{bra_id:3,res_id:1,bra_mdel:9},{bra_id:4,res_id:3,bra_mdel:0},{bra_id:5,res_id:1,bra_mdel:0}],
    category:[category(1,1,'Platos',2),category(2,1,'Bebidas',1),category(3,1,'Sin orden',null),category(4,2,'Platos',1),
      category(5,1,'Retirada',0,9),category(6,3,'Rest eliminado',0),category(7,1,'Nula',0,null),category(8,1,'Postres',1)],
    product:[product(1,1,'Silpancho','35.00'),product(2,1,'Arroz','9.90'),product(3,2,'Agua','0.00'),product(4,4,'Ajeno','20.00'),
      product(5,1,'Oculto','3.00',9),product(6,5,'Categoría inactiva','2.00'),product(7,6,'Rest eliminado','2.00'),
      product(8,1,'Nulo','5.00',null),product(9,1,'Arroz','10.00'),product(10,7,'Categoría nula','4.00')],
    dining_table:[table(1,1),table(2,1,1),table(3,1),table(4,3),table(5,2),table(6,1),table(7,1),table(8,1,3),table(9,4),table(10,1,2,9),table(11,5)],
    table_account:[account(1,1),account(2,3,2),account(3,4),account(4,5),account(5,6,3,{tac_closed_at:now}),account(6,7),account(7,7),account(8,9),account(9,10),account(10,11)],
    order_detail_addition:[],
    addition:[{add_id:1,pro_id:1,add_name:'Queso',add_mdel:0,add_price:'2.00'}],
    order_detail:[{ord_id:1,pro_id:1,ord_unit_price:'30.00',ord_subtotal:'60.00',ord_quantity:2,ord_mdel:0}]
  });
  const state={data:initial(),calls:[],failure:null};
  const reset=()=>Object.assign(state,{data:initial(),calls:[],failure:null});
  const error=code=>new Prisma.PrismaClientKnownRequestError('private SQL', {code,clientVersion:'7'});
  function delegates(get) {
    const related=(row,key)=>{
      const d=get();
      switch(key){
        case 'order_detail':return d.order_detail.filter(r=>r.pro_id===row.pro_id);
        case 'restaurant':return d.restaurant.find(r=>r.res_id===row.res_id);
        case 'category':return d.category.find(r=>r.cat_id===row.cat_id);
        case 'product':return 'add_id' in row ? d.product.find(r=>r.pro_id===row.pro_id) : d.product.filter(r=>r.cat_id===row.cat_id);
        case 'branch':return d.branch.find(r=>r.bra_id===row.bra_id);
        case 'table_account':return d.table_account.filter(r=>r.dta_id===row.dta_id);
      }
    };
    const decimalKey=k=>['add_price','pro_price','tac_total','tac_subtotal'].includes(k);
    const compare=(key,a,b)=>decimalKey(key)?new Prisma.Decimal(a).cmp(b):a<b?-1:a>b?1:0;
    const matches=(row,where={})=>!!row&&Object.entries(where).every(([k,v])=>{
      if(v===undefined)return true;
      if(k==='OR')return v.some(w=>matches(row,w));
      if(k==='AND')return v.every(w=>matches(row,w));
      const rel=related(row,k);
      if(Array.isArray(rel)){if('none'in v)return !rel.some(r=>matches(r,v.none));if('some'in v)return rel.some(r=>matches(r,v.some));}
      if(rel)return matches(rel,v);
      if(v&&typeof v==='object'){
        if('equals'in v)return row[k].toLowerCase()===v.equals.replace(/\\(.)/g,'$1').toLowerCase();
        if('not'in v)return row[k]!==v.not;
        if('notIn'in v)return !v.notIn.includes(row[k]);
        if('contains'in v)return row[k].toLowerCase().includes(v.contains.toLowerCase());
        if('gte'in v||'lte'in v)return row[k]!=null&&(v.gte===undefined||compare(k,row[k],v.gte)>=0)&&(v.lte===undefined||compare(k,row[k],v.lte)<=0);
      }
      return row[k]===v;
    });
    const project=(row,select)=>row?Object.fromEntries(Object.entries(select).map(([k,v])=>{
      if(v===true)return [k,decimalKey(k)?new Prisma.Decimal(row[k]):row[k]];
      const rel=related(row,k);return[k,project(rel,v.select)];
    })):null;
    const normalize=data=>Object.fromEntries(Object.entries(data).filter(([,v])=>v!==undefined).map(([k,v])=>[k,decimalKey(k)?new Prisma.Decimal(v).toFixed(2):v]));
    const unique=(name,row,exclude)=>{
      if(name==='category'&&get().category.some(r=>r.cat_id!==exclude&&r.res_id===row.res_id&&r.cat_name===row.cat_name))throw error('P2002');
    };
    const idKey={addition:'add_id',category:'cat_id',product:'pro_id',table_account:'tac_id'};
    function call(name,operation,args){
      state.calls.push({name,operation,args});
      if(state.failure?.operation===name+'.'+operation){const code=state.failure.code;state.failure=null;throw error(code);}
    }
    function delegate(name){return{
      async findFirst(args){call(name,'findFirst',args);return project(get()[name].find(r=>matches(r,args.where)),args.select);},
      async findUnique(args){call(name,'findUnique',args);return project(get()[name].find(r=>matches(r,args.where)),args.select);},
      async findMany(args){call(name,'findMany',args);const {where,select,skip=0,take,orderBy=[]}=args;
        const rows=get()[name].filter(r=>matches(r,where));rows.sort((a,b)=>{for(const item of orderBy){const [k,v]=Object.entries(item)[0];
          const dir=typeof v==='object'?v.sort:v;
          if(a[k]===null||b[k]===null){if(a[k]===b[k])continue;return a[k]===null?1:-1;}
          const cmp=compare(k,a[k],b[k]);if(cmp)return dir==='asc'?cmp:-cmp;}return 0;});
        return rows.slice(skip,take===undefined?undefined:skip+take).map(r=>project(r,select));},
      async count(args){call(name,'count',args);return get()[name].filter(r=>matches(r,args.where)).length;},
      async create(args){call(name,'create',args);const key=idKey[name];const defaults=name==='category'?{cat_description:null,cat_display_order:null}:name==='product'?{pro_long_description:null,pro_preparation_time:null,pro_servings:null}:{};
        const row={...defaults,...normalize(args.data),[key]:Math.max(0,...get()[name].map(r=>r[key]))+1}; unique(name,row);get()[name].push(row);return project(row,args.select);},
      async updateMany(args){call(name,'updateMany',args);const rows=get()[name].filter(r=>matches(r,args.where));
        for(const r of rows){const data=normalize(args.data);unique(name,{...r,...data},r[idKey[name]]);Object.assign(r,data);}return{count:rows.length};}
    };}
    return Object.fromEntries(Object.keys(initial()).map(name=>[name,delegate(name)]));
  }
  // Serialized fixtures + isolated drafts model conflicts and atomic rollback;
  // they do not establish how real PostgreSQL transactions behave.
  let queue=Promise.resolve();
  const prisma={...delegates(()=>state.data),$transaction(op,options){
    assert.ok(['Serializable','RepeatableRead'].includes(options.isolationLevel));
    const task=queue.then(async()=>{const draft=structuredClone(state.data);state.calls.push({operation:'tx',isolation:options.isolationLevel});
      const result=await op(delegates(()=>draft));if(options.isolationLevel==='RepeatableRead')assert.deepEqual(draft,state.data,'read transaction wrote data');state.data=draft;return result;});
    queue=task.catch(()=>{});return task;
  }};
  return {state,reset,prisma};
}

// Reuse the same historical and QR fixtures without registering the suite twice.
module.exports={fixture,token};
if (require.main === module) test('Etapa 10: categorías, productos y menú QR por HTTP con Prisma simulado',async t=>{
  const {state,reset,prisma}=fixture();
  class MockDb{};Global()(MockDb);Module({providers:[{provide:PrismaService,useValue:prisma}],exports:[PrismaService]})(MockDb);
  class TestModule{};Module({imports:[MockDb,CategoryModule,ProductModule,TableAccountModule]})(TestModule);
  const app=await NestFactory.create(TestModule,{logger:false,abortOnError:false});app.get(TableAccountClock).now=()=>new Date(now);
  app.useGlobalPipes(createValidationPipe());await app.init();t.after(()=>app.close());
  const req=(method,path,body)=>inMemoryRequest(app,method,path,body);const get=path=>req('GET',path);
  const cats=(r=1)=>`/restaurants/${r}/categories`;const prods=(r=1)=>`/restaurants/${r}/products`;
  const createCat=(body,r=1)=>req('POST',cats(r),body);
  const createProd=(body=sampleProduct,c=1,r=1)=>req('POST',cats(r)+`/${c}/products`,body);
  const menu=id=>`/tables/qr/${token(id)}/menu`;
  const expectStatus=async (promise,status)=>{const result=await promise;assert.equal(result.status,status,JSON.stringify(result.body));return result;};
  const ids=(r,k)=>r.body.data.map(x=>x[k]);

  await t.test('categorías: creación, unicidad del restaurante y datos válidos',async()=>{
    reset();const created=await expectStatus(createCat({cat_name:'  Entradas  ',cat_display_order:0}),201);
    assert.deepEqual(created.body,{cat_id:9,res_id:1,cat_name:'Entradas',cat_display_order:0,cat_description:null});
    assert.equal(state.data.category.at(-1).cat_mdel,0);
    await expectStatus(createCat({cat_name:'Entradas'}),409);await expectStatus(createCat({cat_name:'Entradas'},2),201);
    await expectStatus(createCat({cat_name:'Retirada'}),409);
    for(const id of [3,4,99])await expectStatus(createCat({cat_name:'X'},id),404);
    for(const b of [{},{cat_name:null},{cat_name:' '},{cat_name:'a'.repeat(101)},{cat_name:'X',cat_display_order:-1},
      {cat_name:'X',cat_display_order:1.5},{cat_name:'X',cat_display_order:'1'},{cat_name:'X',cat_display_order:true},
      {cat_name:'X',cat_description:'x'.repeat(256)},{cat_name:'X',res_id:2},{cat_name:'X',cat_mdel:9},[]])await expectStatus(createCat(b),400);
  });
  await t.test('categorías: selección, filtros, orden null al final, aislamiento y paginación',async()=>{
    reset();const all=await expectStatus(get(cats()),200);assert.deepEqual(ids(all,'cat_id'),[2,8,1,3]);
    assert.deepEqual(all.body.meta,{page:1,limit:20,total:4,totalPages:1});
    assert.deepEqual(ids(await get(cats()+'?limit=2&page=2'),'cat_id'),[1,3]);
    assert.deepEqual(ids(await get(cats()+'?sortOrder=desc'),'cat_id'),[1,2,8,3]);
    assert.deepEqual(ids(await get(cats()+'?name=bEb'),'cat_id'),[2]);
    assert.deepEqual(ids(await get(cats(2)),'cat_id'),[4]);
    assert.equal((await get(cats()+'?name=zzz')).body.meta.total,0);
    for(const url of [cats(3),cats(99),cats()+'/4',cats()+'/5',cats()+'/7'])await expectStatus(get(url),404);
    for(const url of [cats(0),cats()+'/x',cats()+'?limit=101',cats()+'?sortBy=cat_mdel',cats()+'?res_id=2',cats()+'/1?res_id=2',cats()+'?page=0'])await expectStatus(get(url),400);
    assert.deepEqual(Object.keys((await get(cats()+'/1')).body).sort(),['cat_id','cat_name','cat_description','cat_display_order','res_id'].sort());
  });
  await t.test('categorías: actualización, null, protección y baja lógica sin cascada',async()=>{
    reset();state.data.order_detail=[];const before=structuredClone(state.data.product);
    const changed=await expectStatus(req('PATCH',cats()+'/1',{cat_name:' Comidas ',cat_description:'Principal',cat_display_order:null}),200);
    assert.equal(changed.body.cat_name,'Comidas');assert.equal(changed.body.cat_display_order,null);
    await expectStatus(req('PATCH',cats()+'/1',{cat_description:null}),200);
    await expectStatus(req('PATCH',cats()+'/1',{cat_name:'Bebidas'}),409);
    for(const b of [{},{cat_name:null},{cat_mdel:9},{res_id:2},{cat_id:2}])await expectStatus(req('PATCH',cats()+'/1',b),400);
    await expectStatus(req('PATCH',cats()+'/4',{cat_name:'X'}),404);
    await expectStatus(req('DELETE',cats()+'/1'),409);await expectStatus(req('DELETE',cats()+'/4'),404);
    await expectStatus(req('DELETE',cats()+'/3'),204);assert.equal(state.data.category.find(r=>r.cat_id===3).cat_mdel,9);
    await expectStatus(get(cats()+'/3'),404);assert.deepEqual(state.data.product,before);
  });
  await t.test('productos: creación, precio exacto, URLs y relaciones',async()=>{
    reset();const created=await expectStatus(createProd({...sampleProduct,pro_price:'99999999.99'}),201);
    assert.equal(created.body.pro_price,'99999999.99');assert.equal(created.body.pro_long_description,null);assert.equal(state.data.product.at(-1).pro_mdel,0);
    assert.equal((await expectStatus(createProd({...sampleProduct,pro_price:'0'}),201)).body.pro_price,'0.00');
    assert.equal((await expectStatus(createProd({...sampleProduct,pro_price:'10.1'}),201)).body.pro_price,'10.10');
    for(const price of [1.5,-1,'-1','1.000','100000000.00','1e2','NaN','Infinity',' 1.00','1.00\n','',null])
      await expectStatus(createProd({...sampleProduct,pro_price:price}),400);
    for(const image of ['javascript:alert(1)','data:image/png;base64,abc','https://user:pass@example.com/img','ftp://example.com/i','https://','abc','https://example.com/'+ 'a'.repeat(500)])
      await expectStatus(createProd({...sampleProduct,pro_image:image}),400);
    for(const b of [{...sampleProduct,cat_id:1},{...sampleProduct,pro_mdel:9},{...sampleProduct,pro_id:3},{...sampleProduct,pro_name:' '},
      {...sampleProduct,pro_short_description:null},{...sampleProduct,pro_long_description:'x'.repeat(501)},{...sampleProduct,pro_preparation_time:'a'.repeat(41)},{}])await expectStatus(createProd(b),400);
    for(const c of [4,5,6,7,99])await expectStatus(createProd(sampleProduct,c),404);
  });
  await t.test('productos: filtros SQL, rangos Decimal, paginación y detalle',async()=>{
    reset();const a=await expectStatus(get(prods()),200);assert.deepEqual(ids(a,'pro_id'),[3,2,9,1]);
    assert.deepEqual(ids(await get(prods()+'?categoryId=1&name=ARROZ&sortBy=pro_price&sortOrder=desc'),'pro_id'),[9,2]);
    assert.deepEqual(ids(await get(prods()+'?minPrice=9.90&maxPrice=10.00'),'pro_id'),[2,9]);
    assert.deepEqual(ids(await get(prods()+'?minPrice=0&maxPrice=0'),'pro_id'),[3]);
    const p=await get(prods()+'?limit=1&page=2&sortBy=pro_id');assert.deepEqual(p.body.meta,{page:2,limit:1,total:4,totalPages:4});assert.equal(p.body.data[0].pro_id,2);
    assert.equal((await get(prods()+'?categoryId=8')).body.meta.total,0);
    for(const url of [prods()+'/4',prods()+'/5',prods()+'/6',prods()+'/8',prods()+'?categoryId=4',prods(3)])await expectStatus(get(url),404);
    for(const url of [prods()+'?minPrice=10&maxPrice=1',prods()+'?maxPrice=-1',prods()+'?sortBy=pro_mdel',prods()+'?categoryId=0',prods()+'/0',prods()+'/1?extra=1'])await expectStatus(get(url),400);
    assert.equal((await get(prods()+'/1')).body.pro_price,'35.00');assert.equal((await get(prods()+'/1')).body.pro_long_description,'Detalle');
    assert.ok(!('pro_mdel'in (await get(prods()+'/1')).body));
  });
  await t.test('historial incluso retirado: bloqueo de identidad y baja, edición comercial y atomicidad',async()=>{
    reset();
    state.data.order_detail[0].ord_mdel=9;
    const original=structuredClone(state.data);
    for(const [url,body] of [[cats()+'/1',{cat_name:'Otra',cat_display_order:8}],
      [prods()+'/1',{pro_name:'Otro',pro_price:'1'}],[prods()+'/1',{cat_id:2}]]) {
      await expectStatus(req('PATCH',url,body),409);
      await expectStatus(req('DELETE',url),409);
    }
    assert.deepEqual(state.data,original);
    await expectStatus(req('PATCH',cats()+'/1',{cat_name:' Platos ',cat_description:'Novedad',cat_display_order:8}),200);
    await expectStatus(req('PATCH',prods()+'/1',{pro_name:'Silpancho',cat_id:1,pro_price:'40',pro_image:'https://example.org/a',
      pro_short_description:'Especial',pro_long_description:'Nuevo',pro_preparation_time:'10 min',pro_servings:'2'}),200);
    assert.deepEqual(state.data.order_detail,original.order_detail);
    state.data.product.filter(p=>p.cat_id===1).forEach(p=>p.pro_mdel=9);
    await expectStatus(req('DELETE',cats()+'/1'),409);
    reset();
    await expectStatus(req('PATCH',prods()+'/2',{pro_name:'Otro'}),200);
  });
  await t.test('productos: transferencia, actualización, historial y retiro sin cascada',async()=>{
    reset();state.data.order_detail[0].pro_id=2;const hist=structuredClone({addition:state.data.addition,order_detail:state.data.order_detail});
    const updated=await expectStatus(req('PATCH',prods()+'/1',{cat_id:2,pro_price:'48.75',pro_long_description:null}),200);
    assert.equal(updated.body.cat_id,2);assert.equal(updated.body.pro_price,'48.75');assert.equal(updated.body.pro_long_description,null);
    const locks=state.calls.filter(c=>c.name==='category'&&c.operation==='updateMany').map(c=>c.args.where.cat_id);assert.deepEqual(locks,[1,2]);
    for(const c of [4,5,7,99])await expectStatus(req('PATCH',prods()+'/1',{cat_id:c}),404);
    for(const b of [{},{cat_id:null},{pro_price:null},{pro_name:null},{pro_mdel:9},{res_id:2},{pro_id:8}])await expectStatus(req('PATCH',prods()+'/1',b),400);
    await expectStatus(req('PATCH',prods()+'/4',{pro_name:'Ajeno'}),404);
    await expectStatus(req('DELETE',prods()+'/1'),204);assert.equal(state.data.product.find(r=>r.pro_id===1).pro_mdel,9);
    await expectStatus(get(prods()+'/1'),404);await expectStatus(req('DELETE',prods()+'/1'),404);
    assert.deepEqual({addition:state.data.addition,order_detail:state.data.order_detail},hist);
    await expectStatus(req('DELETE',prods()+'/3'),204);await expectStatus(req('DELETE',cats()+'/2'),204);
  });
  await t.test('menú: contexto vigente, sucursales, orden, selección mínima y solo lectura',async()=>{
    reset();const before=structuredClone(state.data);
    const categories=await expectStatus(get(menu(1)+'/categories'),200);assert.deepEqual(ids(categories,'cat_id'),[2,8,1,3]);
    assert.equal(categories.headers.get('cache-control'),'no-store');assert.deepEqual(categories.body.meta,{page:1,limit:20,total:4,totalPages:1});
    assert.deepEqual(Object.keys(categories.body.data[0]).sort(),['cat_id','cat_description','cat_name','cat_display_order'].sort());
    const products=await expectStatus(get(menu(1)+'/categories/1/products'),200);assert.deepEqual(ids(products,'pro_id'),[2,9,1]);
    assert.equal(products.headers.get('cache-control'),'no-store');assert.deepEqual(Object.keys(products.body.data[0]).sort(),['cat_id','pro_id','pro_name','pro_short_description','pro_image','pro_price'].sort());
    const detail=await expectStatus(get(menu(1)+'/products/1'),200);assert.equal(detail.headers.get('cache-control'),'no-store');assert.equal(detail.body.pro_long_description,'Detalle');
    assert.deepEqual(Object.keys(detail.body).sort(),['cat_id','pro_id','pro_name','pro_short_description','pro_long_description','pro_image','pro_price','pro_preparation_time','pro_servings'].sort());
    assert.deepEqual(ids(await get(menu(5)+'/categories'),'cat_id'),[4]);assert.deepEqual(ids(await get(menu(11)+'/categories'),'cat_id'),[2,8,1,3]);
    assert.equal((await get(menu(1)+'/categories/8/products')).body.meta.total,0);
    for(const path of ['/categories/4/products','/categories/5/products','/products/4','/products/5','/products/6'])await expectStatus(get(menu(1)+path),404);
    for(const path of ['/categories?restaurantId=2','/categories?sortBy=cat_name','/categories/1/products?limit=101','/products/1?res_id=2'])await expectStatus(get(menu(1)+path),400);
    assert.deepEqual(state.data,before);assert.ok(state.calls.every(c=>!['create','updateMany'].includes(c.operation)));
    const selects=state.calls.filter(c=>c.operation==='findMany'&&c.name==='product').map(c=>c.args.select);
    assert.ok(selects.every(s=>!s.pro_long_description&&!s.pro_mdel&&!s.addition));
    assert.ok(state.calls.filter(c=>c.name==='dining_table').every(c=>!c.args.select.dta_qr_code));
    assert.ok(!JSON.stringify([categories.body,products.body,detail.body]).includes(token(1)));
  });
  await t.test('menú: QR inválidos, cuenta ausente/CxC/terminal/inconsistente y fecha inválida',async()=>{
    reset();const before=structuredClone(state.data);for(const id of [2,3,6,7,8]){
      for(const p of ['/categories','/categories/1/products','/products/1'])await expectStatus(get(menu(id)+p),409);
    }
    for(const id of [4,9,10,99])await expectStatus(get(menu(id)+'/categories'),404);
    await expectStatus(get('/tables/qr/bad/menu/categories'),404);assert.deepEqual(state.data,before);
    for(const extras of [{tac_mdel:9},{tac_opened_at:null},{tac_opened_at:new Date(+now+86400000)},{tac_status:7},{tac_closed_at:now}]){
      reset();Object.assign(state.data.table_account[0],extras);await expectStatus(get(menu(1)+'/categories'),409);
    }
    reset();const current=await expectStatus(get(`/tables/qr/${token(1)}/accounts/current`),200);
    assert.deepEqual(current.body,{exists:true,status:'ACTIVE',canReceiveOrders:true});
    await expectStatus(get(`/tables/qr/${token(2)}/accounts/current`),404);
  });
  await t.test('integración etapa 9 → 10: apertura existente, acceso y nuevo escaneo sin duplicación',async()=>{
    reset();const accounts=`/tables/qr/${token(2)}/accounts`;
    await expectStatus(get(menu(2)+'/categories'),409);
    const opened=await expectStatus(req('POST',accounts),201);
    assert.deepEqual(opened.body,{exists:true,status:'ACTIVE',canReceiveOrders:true});
    const afterOpen=structuredClone(state.data);
    const openedAccount=state.data.table_account.find(r=>r.dta_id===2);
    assert.equal(openedAccount.tac_opened_at.toISOString(),now.toISOString());
    assert.equal(state.data.dining_table.find(r=>r.dta_id===2).dta_status,2);
    assert.deepEqual(ids(await expectStatus(get(menu(2)+'/categories'),200),'cat_id'),[2,8,1,3]);
    await expectStatus(req('POST',accounts),409);
    assert.deepEqual((await expectStatus(get(accounts+'/current'),200)).body,opened.body);
    await expectStatus(get(menu(2)+'/products/1'),200);
    assert.deepEqual(state.data,afterOpen,'no nuevas cuentas, cambios de estado ni reinicio de tiempo');
  });
  await t.test('compatibilidad de estados de etapa 9 y acceso al menú en una única instantánea',async()=>{
    const accountPath=`/tables/qr/${token(1)}/accounts/current`;
    // A valid closed history does not block a new active visit. Unknown,
    // deleted or unclosed historical blockers must still block the menu.
    for(const {extras,expectedCurrent,expectedMenu} of [
      {extras:{},expectedCurrent:200,expectedMenu:200},
      {extras:{tac_status:2},expectedCurrent:200,expectedMenu:409},
      {extras:{tac_status:3,tac_closed_at:now},expectedCurrent:409,expectedMenu:409},
      {extras:{tac_status:4},expectedCurrent:409,expectedMenu:409},
      {extras:{tac_mdel:null},expectedCurrent:409,expectedMenu:409},
      {extras:{tac_status:7},expectedCurrent:409,expectedMenu:409},
    ]){
      reset();Object.assign(state.data.table_account[0],extras);
      await expectStatus(get(accountPath),expectedCurrent);
      state.calls.length=0;const before=structuredClone(state.data);
      await expectStatus(get(menu(1)+'/categories'),expectedMenu);
      assert.deepEqual(state.calls.filter(c=>c.operation==='tx').map(c=>c.isolation),['RepeatableRead']);
      assert.deepEqual(state.data,before);
    }
    reset();state.data.table_account.push(account(20,1,3,{tac_closed_at:now}));
    await expectStatus(get(accountPath),200);await expectStatus(get(menu(1)+'/categories'),200);
    for(const extras of [{tac_status:7},{tac_mdel:9},{tac_status:3,tac_closed_at:null}]){
      reset();state.data.table_account.push(account(20,1,1,extras));
      await expectStatus(get(accountPath),409);await expectStatus(get(menu(1)+'/categories'),409);
    }
    reset();state.calls.length=0;await expectStatus(get(menu(1)+'/categories/1/products'),200);
    assert.deepEqual(state.calls.filter(c=>c.operation==='tx').map(c=>c.isolation),['RepeatableRead']);
    assert.deepEqual(Object.keys(state.calls.find(c=>c.name==='table_account').args.select).sort(),
      ['tac_status','tac_mdel','tac_opened_at','tac_closed_at'].sort());
    assert.equal(state.calls.find(c=>c.name==='table_account').args.take,2);
  });
  await t.test('concurrencia simulada: nombres, creación contra baja, transferencia contra baja y rollback',async()=>{
    reset();const results=await Promise.all([createCat({cat_name:'Paralelo'}),createCat({cat_name:'Paralelo'})]);
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);assert.equal(state.data.category.filter(r=>r.cat_name==='Paralelo').length,1);
    reset();const creation=await Promise.all([createProd(sampleProduct,8),req('DELETE',cats()+'/8')]);
    assert.ok([201,404].includes(creation[0].status));assert.ok([204,409].includes(creation[1].status));
    assert.ok(!(state.data.category.find(r=>r.cat_id===8).cat_mdel===9&&state.data.product.some(r=>r.cat_id===8&&r.pro_mdel===0)));
    reset();const transfer=await Promise.all([req('PATCH',prods()+'/2',{cat_id:8}),req('DELETE',cats()+'/8')]);
    assert.ok([200,404].includes(transfer[0].status));assert.ok([204,409].includes(transfer[1].status));
    assert.ok(!(state.data.category.find(r=>r.cat_id===8).cat_mdel===9&&state.data.product.some(r=>r.cat_id===8&&r.pro_mdel===0)));
    reset();const before=structuredClone(state.data);state.failure={operation:'product.create',code:'P2034'};
    const error=await expectStatus(createProd(sampleProduct,8),409);assert.ok(!JSON.stringify(error.body).includes('private SQL'));assert.deepEqual(state.data,before);
    assert.ok(state.calls.some(c=>c.name==='category'&&c.operation==='updateMany'));
    state.failure={operation:'product.updateMany',code:'P2034'};await expectStatus(req('PATCH',prods()+'/2',{cat_id:8}),409);assert.deepEqual(state.data,before);
  });
});
