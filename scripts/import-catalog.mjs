import { readFile } from 'node:fs/promises';

// The local editor exports a JavaScript declaration containing plain JSON.
const source=process.argv[2]||'catalogo.js';
const data=await readFile(source,'utf8');
const match=data.match(/^\s*const catalog\s*=\s*([\s\S]+);\s*$/);
if(!match) throw new Error('Arquivo de catálogo inválido.');
const {products,whatsapp}=JSON.parse(match[1]);
const sqlText=value=>"'"+String(value).replaceAll("'","''")+"'";
const cents=value=>Math.round(Number(value)*100);
console.log('BEGIN;');
for(const p of products){
  if(!Number.isSafeInteger(p.id)||!Number.isFinite(p.basePrice)||p.basePrice<=0) throw new Error('Cadastro antigo inválido.');
  const variants=p.colors.flatMap(c=>p.storages.map(s=>({
    color:c.name,storage:s.size,price:cents(p.basePrice+s.priceModifier)
  })));
  const media=p.image?.startsWith('data:')?'':p.image;
  const stock=p.stock==null?'NULL':String(Number(p.stock));
  if(stock!=='NULL'&&!/^\d+$/.test(stock)) throw new Error('Estoque inválido.');
  const details={variants,gallery:media?[media]:[],description:p.description,
    screen:p.screen,camera:p.camera,chip:p.chip,badge:p.discountBadge||'',batteryHealth:p.batteryHealth??null};
  const values=[p.id,sqlText(p.name),sqlText(p.brand),sqlText(p.condition),cents(p.basePrice),
    p.oldPrice>p.basePrice?cents(p.oldPrice):'NULL',stock, p.hidden?'false':'true', sqlText(JSON.stringify(details))+'::jsonb'];
  console.log('INSERT INTO products(id,name,brand,condition,price,old_price,stock,active,details) VALUES ('+
    values.join(',')+') ON CONFLICT(id) DO NOTHING;');
}
if (/^55\d{10,11}$/.test(whatsapp)&&whatsapp!=='5586999999999') {
  console.log("INSERT INTO sellers(name,phone) SELECT 'Qcell',"+sqlText(whatsapp)+" WHERE NOT EXISTS(SELECT 1 FROM sellers);");
}
console.log("SELECT setval(pg_get_serial_sequence('products','id'),greatest(99,coalesce((SELECT max(id) FROM products),0)),true);");
console.log('COMMIT;');
