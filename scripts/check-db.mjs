import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
const db=new PGlite();
try {
  await db.exec(await readFile('db/schema.sql','utf8'));
  await db.exec(execFileSync(process.execPath,['scripts/import-catalog.mjs'],{encoding:'utf8'}));
  const {rows}=await db.query('SELECT id,details FROM products ORDER BY id');
  assert.ok(rows.length>0);
  const p=rows[0], v=p.details.variants[0];
  const cart=JSON.stringify([{id:p.id,color:v.color,storage:v.storage,qty:1}]);
  await db.query('UPDATE products SET stock=2 WHERE id=$1',[p.id]);
  await db.exec(`INSERT INTO sellers(name,phone,sort_order) VALUES
    ('Teste A','5511000000001',1),('Teste B','5511000000002',2);
  INSERT INTO coupons(code,kind,amount,max_uses) VALUES('TESTE10','percent',10,1);`);
  const quote=(coupon)=>db.query('SELECT quote_order($1::jsonb,$2) AS q',[cart,coupon]);
  const order=(ref,code='',seller=null)=>db.query("SELECT create_lead($1,$2::jsonb,$3,'Pessoa Teste','Cidade Teste',$4) AS q",[ref,cart,code,seller]);
  assert.equal((await quote('TESTE10')).rows[0].q.discount,Math.round(v.price/10));
  await assert.rejects(quote('INVALIDO'),/inválido/);
  const first=randomUUID();
  assert.match((await order(first,'TESTE10')).rows[0].q.url,/^5511000000001\|/);
  assert.match((await order(first,'TESTE10')).rows[0].q.url,/^5511000000001\|/);
  await assert.rejects(quote('TESTE10'),/esgotado/);
  assert.match((await order(randomUUID(),'',1)).rows[0].q.url,/^5511000000001\|/);
  assert.match((await order(randomUUID())).rows[0].q.url,/^5511000000002\|/);
  await db.query("SELECT update_lead($1,'vendido',NULL::bigint)",[first]);
  await db.query("SELECT update_lead($1,'vendido',NULL::bigint)",[first]);
  assert.equal((await db.query('SELECT stock FROM products WHERE id=$1',[p.id])).rows[0].stock,1);
  await assert.rejects(db.query('SELECT quote_order($1::jsonb,$2)',[JSON.stringify([
    {id:p.id,color:v.color,storage:v.storage,qty:2}
  ]),'']),/estoque/);
  console.log('PostgreSQL: catálogo importado, cupom válido/inválido/esgotado, idempotência, rodízio, escolha manual e baixa de estoque.');
} finally {
  await db.close();
}
