import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {dashboardReport,reportPeriods} from '../src/dashboard-report.mjs';
import {createWorker} from '../src/worker.mjs';

const now=new Date('2026-12-16T02:05:00Z'); // 15/12, 23h05 em Brasília.
const preset=key=>new URLSearchParams({period:key});
const custom=(from,to)=>new URLSearchParams({period:'custom',from,to});
assert.deepEqual(reportPeriods(preset('week'),now).previous,{from:'2026-12-02',to:'2026-12-08'});
assert.deepEqual(reportPeriods(preset('month'),now).current,{from:'2026-11-16',to:'2026-12-15'});
assert.throws(()=>reportPeriods(custom('2026-02-29','2026-12-10'),now),{status:400});
assert.throws(()=>reportPeriods(custom('2026-12-15','2026-12-14'),now),{status:400});
assert.throws(()=>reportPeriods(custom('2026-12-15','2026-12-16'),now),{status:400});
assert.throws(()=>reportPeriods(preset('unexpected'),now),{status:400});

const db=await PGlite.create('memory://');
const sql=(parts,...values)=>db.query(parts.reduce((result,part,i)=>result+(i?'$'+i:'')+part,''),values).then(result=>result.rows);
try{
  await db.exec(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.exec(`
    INSERT INTO sellers(name,phone) VALUES('Teste','5500000000000');
    INSERT INTO coupons(code,kind,amount) VALUES('TEST','percent',10);
    INSERT INTO events(kind,created) VALUES
      ('visita','2026-12-15T02:50:00Z'),
      ('visita','2026-12-15T02:04:00Z'),
      ('visita','2026-12-15T03:00:00Z'),
      ('produto','2026-12-15T18:00:00Z'),
      ('visita','2026-12-16T02:06:00Z');
    INSERT INTO leads(id,customer,city,seller,items,subtotal,discount,coupon,state,whatsapp,created)
    VALUES(gen_random_uuid(),'Teste','São Paulo',1,'[]',150000,15000,'TEST','vendido','','2026-12-15T15:00:00Z'),
          (gen_random_uuid(),'Teste','São Paulo',1,'[]',150000,0,NULL,'novo','','2026-12-16T01:00:00Z');
  `);
  const today=await dashboardReport(sql,preset('today'),now);
  assert.equal(today.today,'2026-12-15');
  assert.equal(today.previous.totals.visits,1);
  assert.equal(today.current.totals.visits,1);
  assert.equal(today.current.totals.clicks,1);
  assert.equal(today.current.totals.orders,2);
  assert.equal(today.current.totals.conversion,.5);
  assert.deepEqual(today.current.daily['2026-12-15'],{visits:1,orders:2,sold:1});
  assert.equal(today.sellers[0].orders,2);
  assert.equal(today.current.totals.coupons,1);
  assert.equal(today.previous.totals.conversion,null);

  const historical=await dashboardReport(sql,custom('2026-12-14','2026-12-14'),now);
  assert.equal(historical.current.totals.visits,2);
  assert.equal(historical.partialDay,false);
  const blank=await dashboardReport(sql,custom('2026-10-01','2026-10-07'),now);
  assert.deepEqual(blank.current.daily,{});
  assert.equal(blank.sellers.length,0);

  const app=createWorker(()=>sql);
  const url='http://localhost/api/admin/dashboard?period=week';
  const denied=await app.fetch(new Request(url),{});
  assert.equal(denied.status,401);
  const rawToken='a'.repeat(64);
  const sessionToken=createHash('sha256').update(rawToken).digest('hex');
  const [owner]=await sql`INSERT INTO members(name,email,role) VALUES('Teste','dashboard@example.test','dono') RETURNING id`;
  await sql`INSERT INTO sessions(token,member,expires) VALUES(${sessionToken},${owner.id},now()+interval '1 hour')`;
  const response=await app.fetch(new Request(url,{headers:{Cookie:'qcell='+rawToken}}),{});
  assert.equal(response.status,200);
  assert.equal((await response.json()).days,7);
  console.log('Relatório: datas, Brasília, comparação parcial, cupons, conversão, períodos vazios, vendedores e rota autenticada verificados.');
}finally{await db.close();}
