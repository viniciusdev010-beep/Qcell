import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createWorker} from '../src/worker.mjs';
import {soldItemsReport} from '../src/sold-items.mjs';

const db=await PGlite.create('memory://');
const sql=(parts,...values)=>db.query(parts.reduce((query,part,i)=>query+(i?'$'+i:'')+part,''),values).then(result=>result.rows);
const now=new Date('2026-12-16T03:25:00Z');
const period=extra=>new URLSearchParams({period:'custom',from:'2026-12-15',to:'2026-12-15',...extra});
try {
  await db.exec(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.exec(`
    INSERT INTO sellers(name,phone) VALUES('Ana','5500000000000'),('Bruno','5500000000000');
    INSERT INTO leads(id,customer,city,seller,items,subtotal,discount,state,whatsapp,created)
    VALUES(gen_random_uuid(),'Não deve sair','São Paulo',1,
      '[{"name":"Aparelho A","color":"Azul","storage":"256 GB","condition":"Lacrado","qty":2,"price":399000},{"name":"Aparelho B","qty":1,"price":250000}]',
      1048000,10000,'vendido','','2026-12-15T23:00:00Z'),
    (gen_random_uuid(),'Teste','São Paulo',1,'[]',400000,0,'vendido','','2026-12-15T22:00:00Z'),
    (gen_random_uuid(),'Teste','São Paulo',1,'[{"name":"Pendente","qty":8,"price":50000}]',400000,0,'novo','','2026-12-15T22:00:00Z'),
    (gen_random_uuid(),'Teste','São Paulo',2,'[{"name":"Aparelho C","qty":1,"price":399000}]',399000,0,'vendido','','2026-12-16T02:59:59Z'),
    (gen_random_uuid(),'Teste','São Paulo',2,'[{"name":"Dia seguinte","qty":9}]',399000,0,'vendido','','2026-12-16T03:00:00Z');
  `);
  const all=await soldItemsReport(sql,period(),now);
  assert.equal(all.lines,3);
  assert.equal(all.units,4);
  assert.equal(all.orders,2);
  assert.equal(all.orders_without_items,1);
  assert.equal(all.items[0].seller_name,'Bruno');
  const ana=await soldItemsReport(sql,period({seller:'1',page:'99'}),now);
  assert.equal(ana.page,1);
  assert.equal(ana.units,3);
  assert.equal(ana.items[0].name,'Aparelho A');
  assert.equal(ana.items[0].color,'Azul');
  assert.equal(ana.items[0].quantity,2);
  assert.equal(ana.items[0].unit_price,399000);
  assert.equal(ana.items[0].order_id,ana.items[1].order_id);
  assert.ok(!JSON.stringify(all).includes('Não deve sair'));
  await assert.rejects(soldItemsReport(sql,period({seller:'invalid'}),now),{status:400});

  await db.exec(`
    INSERT INTO leads(id,customer,city,seller,items,subtotal,discount,state,whatsapp,created)
    SELECT gen_random_uuid(),'Teste','São Paulo',2,
      '[{"name":"Aparelho paginado","qty":2,"price":399000}]',798000,0,'vendido','','2026-12-15T23:20:00Z'
    FROM generate_series(1,13)
  `);
  const first=await soldItemsReport(sql,period({seller:'2'}),now);
  const second=await soldItemsReport(sql,period({seller:'2',page:'2'}),now);
  assert.equal(first.units,27);
  assert.equal(second.units,first.units);
  assert.equal(first.items.length,12);
  assert.equal(second.items.length,2);
  const orderIds=new Set(first.items.map(item=>item.order_id));
  assert.ok(second.items.every(item=>!orderIds.has(item.order_id)));

  const worker=createWorker(()=>sql), url='http://localhost/api/admin/sold-items?period=week';
  const anonymous=await worker.fetch(new Request(url),{});
  assert.equal(anonymous.status,401);
  for(const [role,expected] of [['dono',200],['admin',403],['vendedor',403]]){
    const token=createHash('sha256').update(role).digest('hex');
    const digest=createHash('sha256').update(token).digest('hex');
    const [member]=await sql`INSERT INTO members(name,email,role) VALUES(${role},${role+'@test.local'},${role}) RETURNING id`;
    await sql`INSERT INTO sessions(token,member,expires) VALUES(${digest},${member.id},now()+interval '1 hour')`;
    const response=await worker.fetch(new Request(url,{headers:{Cookie:'qcell='+token}}),{});
    assert.equal(response.status,expected);
  }
  console.log('Itens vendidos: snapshots, quantidade, variação, preço, fuso, paginação, exclusão de pendentes e acesso do proprietário verificados.');
}finally{await db.close();}
