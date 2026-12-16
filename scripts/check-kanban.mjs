import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {ordersBoard} from '../src/orders-board.mjs';
import {createWorker} from '../src/worker.mjs';

const db=await PGlite.create('memory://');
const sql=(parts,...values)=>db.query(parts.reduce((query,part,i)=>query+(i?'$'+i:'')+part,''),values).then(result=>result.rows);
const now=new Date('2026-12-16T03:30:00Z');
const local='http://localhost';
const orderId='41a1f880-ba7c-4407-881a-111111111111';
const secondId='b1a1f880-ba7c-4407-881a-111111111111';
const params=fields=>new URLSearchParams({period:'custom',from:'2026-12-15',to:'2026-12-15',...fields});

try{
  await db.exec(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.exec(`
    INSERT INTO products(id,name,brand,condition,price,stock) VALUES(1,'Aparelho','Marca','Lacrado',200000,10);
    INSERT INTO sellers(name,phone) VALUES('Ana','5500000000000'),('Bruno','5500000000000');
    INSERT INTO leads(id,customer,city,seller,items,subtotal,discount,state,whatsapp,created)
    VALUES ('${orderId}','Teste','São Paulo',1,'[{"id":1,"name":"Aparelho","qty":2,"price":200000}]',
        400000,0,'novo','','2026-12-16T02:59:59Z'),
      ('${secondId}','Teste','São Paulo',2,'[{"id":1,"name":"Aparelho","qty":1,"price":200000}]',
        200000,50000,'em atendimento','','2026-12-15T20:00:00Z'),
      (gen_random_uuid(),'Teste','São Paulo',1,'[]',90000,0,'perdido','','2026-12-16T03:00:00Z');
    INSERT INTO leads(id,customer,city,seller,items,subtotal,discount,state,whatsapp,created)
    SELECT gen_random_uuid(),'Teste','São Paulo',2,'[]',90000,0,'novo','','2026-12-15T15:00:00Z'
      FROM generate_series(1,7);
  `);
  const first=await ordersBoard(sql,params({}),now);
  assert.deepEqual(first.columns.map(column=>column.count),[8,1,0,0]);
  assert.equal(first.columns[0].orders.length,6);
  const next=await ordersBoard(sql,params({page0:'2'}),now);
  assert.equal(next.columns[0].orders.length,2);
  assert.ok(next.columns[0].orders.every(order=>!first.columns[0].orders.some(old=>old.id===order.id)));
  const filtered=await ordersBoard(sql,params({seller:'1',q:'#41A1F880'}),now);
  assert.equal(filtered.columns[0].orders[0].id,orderId);
  assert.equal(filtered.columns[1].count,0);
  const wrongSeller=await ordersBoard(sql,params({seller:'2',q:orderId}),now);
  assert.equal(wrongSeller.columns[0].count,0);
  await assert.rejects(ordersBoard(sql,params({page0:'-1'}),now),{status:400});

  const app=createWorker(()=>sql);
  async function session(role){
    const value=createHash('sha256').update(role).digest('hex');
    const digest=createHash('sha256').update(value).digest('hex');
    const [member]=await sql`INSERT INTO members(name,email,role) VALUES(${role},${role+'@test.local'},${role}) RETURNING id`;
    await sql`INSERT INTO sessions(token,member,expires) VALUES(${digest},${member.id},now()+interval '1 hour')`;
    return 'qcell='+value;
  }
  const seller=await session('vendedor'), support=await session('suporte'), readOnly=await session('leitura');
  const listUrl=local+'/api/admin/orders?view=kanban&period=week';
  assert.equal((await app.fetch(new Request(listUrl),{})).status,401);
  assert.equal((await app.fetch(new Request(listUrl,{headers:{Cookie:readOnly}}),{})).status,200);
  const move=(cookie,state)=>app.fetch(new Request(local+'/api/admin/orders/'+orderId,{
    method:'POST',headers:{Origin:local,'Content-Type':'application/json',Cookie:cookie},
    body:JSON.stringify({state})
  }),{});
  assert.equal((await move(readOnly,'em atendimento')).status,403);
  assert.equal((await move(support,'vendido')).status,403);
  assert.equal((await move(support,'em atendimento')).status,200);
  assert.equal((await move(seller,'vendido')).status,200);
  const [product]=await sql`SELECT stock FROM products WHERE id=1`;
  assert.equal(product.stock,8);
  assert.equal((await move(seller,'perdido')).status,400);
  console.log('Kanban: busca parcial, filtros, fuso, paginação, leitura autenticada, papéis e baixa de estoque conferidos.');
}finally{await db.close();}
