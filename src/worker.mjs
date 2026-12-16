import { neon } from '@neondatabase/serverless';
import { dashboardReport } from './dashboard-report.mjs';
import { soldItemsReport } from './sold-items.mjs';
import { ordersBoard } from './orders-board.mjs';

const roles = ['admin','gerente','vendedor','suporte','leitura'];
const managers = ['dono','admin','gerente'];
const states = ['novo','em atendimento','vendido','perdido'];
const fail = (message, status=400) => { throw Object.assign(new Error(message), {status}); };
const json = (value, init={}) => Response.json(value, {...init, headers: {
  'cache-control':'no-store', 'x-content-type-options':'nosniff', ...init.headers
}});
const text = (value, max=200) => typeof value==='string' ? value.trim().slice(0,max) : '';
const int = (value, min, max) => {
  if (value === '' || value == null || typeof value==='boolean' || !Number.isSafeInteger(Number(value)) ||
      Number(value)<min || Number(value)>max) fail('Confira os campos numéricos.');
  return Number(value);
};
const optional = (value, min, max) => value==='' || value==null ? null : int(value,min,max);
const choice = (value, options) => options.includes(value) ? value : fail('Opção inválida.');
const id = value => int(value,1,Number.MAX_SAFE_INTEGER);
const email = value => {
  const address=text(value,254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) fail('Informe um e-mail válido.');
  return address;
};
const required = (value, limit) => text(value,limit) || fail('Preencha os campos obrigatórios.');
const code = value => text(value,32).toUpperCase();
const uuid = value => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value) ? value : fail('Pedido inválido.');
const media = value => {
  const url=text(value,500);
  if (!url || /^https:\/\/[^\s]+$/i.test(url) || /^\/media\/[\w.-]+$/.test(url) ||
      /^\/?(?:iphone(?:%20| )17(?:%20| )pro(?:%20| )max\.jpg|telefone\.svg)$/i.test(url)) return url;
  fail('Use uma URL HTTPS ou envie o arquivo para a loja.');
};
const encoder=new TextEncoder();
const hex=data=>Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('');
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const equal=(a,b)=>a.length===b.length && [...a].reduce((diff,ch,i)=>diff|(ch.charCodeAt(0)^b.charCodeAt(i)),0)===0;
async function passwordHash(password, pepper, salt=token()) {
  if(!pepper || pepper.length<32) fail('A chave de autenticação ainda não está configurada.',503);
  const secret=await crypto.subtle.importKey('raw',encoder.encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const material=await crypto.subtle.sign('HMAC',secret,encoder.encode(password));
  const key=await crypto.subtle.importKey('raw',material,'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:100000,hash:'SHA-256'},key,256);
  return salt+'.'+hex(bits);
}
function newPassword(value){
  if (typeof value!=='string' || value.length<12 || value.length>128) fail('Use de 12 a 128 caracteres na senha.');
  return value;
}
async function limit(sql, key, maximum, minutes) {
  const [row]=await sql`INSERT INTO rate_limits(key,count,until_at) VALUES(${key},1,now()+${minutes}*interval '1 minute')
    ON CONFLICT(key) DO UPDATE SET count=CASE WHEN rate_limits.until_at<=now() THEN 1 ELSE rate_limits.count+1 END,
    until_at=CASE WHEN rate_limits.until_at<=now() THEN excluded.until_at ELSE rate_limits.until_at END RETURNING count`;
  if (row.count>maximum) fail('Muitas tentativas. Aguarde e tente novamente.',429);
}
const sessionHeader=(value, max=43200)=>'qcell='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+max;
const motionMediaTypes = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','model/gltf-binary':'glb'};
const audit=(sql,actor,action,target)=>sql`INSERT INTO audit(actor,action,target) VALUES(${actor},${action},${String(target)})`;
const requireRole=(member, allowed)=>{ if(!allowed.includes(member.role)) fail('Permissão insuficiente.',403); };

function cartInput(value) {
  if(!Array.isArray(value)||value.length<1||value.length>20) fail('Selecione os aparelhos para continuar.');
  return JSON.stringify(value.map(x=>({id:id(x.id),color:required(x.color,70),storage:required(x.storage,70),qty:int(x.qty,1,20)})));
}
function productInput(b) {
  const price=int(b.price,1,10000000);
  const variants=b.variants;
  if(!Array.isArray(variants)||!variants.length||variants.length>60) fail('Cadastre pelo menos uma variação.');
  const combinations=variants.map(v=>({color:required(v.color,70),storage:required(v.storage,70),price:int(v.price,1,10000000)}));
  if(new Set(combinations.map(v=>JSON.stringify([v.color,v.storage]))).size!==combinations.length) fail('Há variações repetidas.');
  const details={variants:combinations, gallery:(Array.isArray(b.gallery)?b.gallery:[]).slice(0,8).map(media).filter(Boolean),
    model:media(b.model), description:text(b.description,1800), warranty:text(b.warranty,600),
    screen:text(b.screen), camera:text(b.camera), chip:text(b.chip), badge:text(b.badge,30)};
  return [required(b.name,110),required(b.brand,45),choice(b.condition,['Lacrado','Seminovo']),price,
    optional(b.old_price,price+1,10000000),int(b.installments,1,24),optional(b.stock,0,100000),b.active!==false,JSON.stringify(details)];
}

export async function api(request, env, sql) {
  const url=new URL(request.url);
  const [, , area, action, rawId]=url.pathname.split('/');
  const get=request.method==='GET';
  if (!get && request.method!=='POST') fail('Método inválido.',405);
  if (!get && request.headers.get('origin')!==url.origin) fail('Solicitação fora da loja.',403);
  const body=async()=>{
    if (!request.headers.get('content-type')?.startsWith('application/json')) fail('Formato inválido.',415);
    const input=await request.text();
    if(input.length>65536) fail('Dados acima do limite.',413);
    try { return JSON.parse(input) || {}; } catch { fail('Dados inválidos.'); }
  };
  const ip=async()=>digest(request.headers.get('CF-Connecting-IP')||'local');
  if(area==='catalog' && get){
    const [products, [settings]]=await sql.transaction([
      sql`SELECT * FROM products WHERE active AND stock IS DISTINCT FROM 0 ORDER BY id`,
      sql`SELECT featured,title,subtitle,banner,instagram FROM settings WHERE id=1`
    ]);
    return json({products,settings});
  }
  if(area==='sellers' && get) return json(await sql`SELECT id,name,photo FROM available_sellers()`);
  if(area==='event' && !get){
    await limit(sql,'event:'+await ip(),240,10);
    const b=await body();
    const kind=choice(b.kind,['visita','produto']);
    await sql`INSERT INTO events(kind,product) VALUES(${kind},${kind==='produto'?id(b.id):null})`;
    return json({ok:true});
  }
  if(['quote','checkout'].includes(area) && !get){
    await limit(sql,area+':'+await ip(),area==='quote'?90:25,10);
    const b=await body();
    const cart=cartInput(b.items);
    if(area==='quote'){
      const [row]=await sql`SELECT quote_order(${cart}::jsonb,${code(b.coupon)}) AS result`;
      return json(row.result);
    }
    const [row]=await sql`SELECT create_lead(${uuid(b.ref)}::uuid,${cart}::jsonb,${code(b.coupon)},
      ${required(b.customer,100)},${required(b.city,100)},${optional(b.seller,1,Number.MAX_SAFE_INTEGER)}) AS result`;
    const split=row.result.url.indexOf('|');
    return json({id:row.result.id,url:'https://wa.me/'+row.result.url.slice(0,split)+'?text='+encodeURIComponent(row.result.url.slice(split+1))});
  }
  if(area==='auth' && !get){
    await limit(sql,'auth:'+await ip(),25,15);
    const b=await body();
    let member;
    if(action==='setup'){
      const secret=env.BOOTSTRAP_TOKEN;
      if (!secret || !equal(await digest(text(b.token,200)),await digest(secret))) fail('Código de configuração inválido.',403);
      const password=await passwordHash(newPassword(b.password),env.AUTH_PEPPER);
      const [owner]=await sql`INSERT INTO members(name,email,role,password) VALUES('Nicolas',${email(b.email)},'dono',${password})
        ON CONFLICT DO NOTHING RETURNING id`;
      if (!owner) fail('O primeiro acesso já está configurado.',409);
      member=owner;
      await audit(sql,owner.id,'equipe.primeiro-acesso',owner.id);
    } else if(action==='activate'){
      const password=await passwordHash(newPassword(b.password),env.AUTH_PEPPER);
      const hash=await digest(text(b.token,200));
      [member]=await sql`WITH used AS (
        DELETE FROM access_links WHERE token=${hash} AND expires>now() RETURNING member
      ), changed AS (
        UPDATE members m SET password=${password} FROM used WHERE m.id=used.member AND m.active RETURNING m.id
      ), expired AS (
        DELETE FROM sessions WHERE member IN (SELECT id FROM changed)
      ), logged AS (
        INSERT INTO audit(actor,action,target) SELECT id,'equipe.ativar-acesso',id::text FROM changed
      ) SELECT id FROM changed`;
      if(!member) fail('Link inválido ou vencido.',403);
    } else if(action==='login'){
      const address=email(b.email);
      await limit(sql,'login:'+await digest(address),12,15);
      [member]=await sql`SELECT id,password FROM members WHERE email=${address} AND active`;
      const candidate=await passwordHash(text(b.password,128),env.AUTH_PEPPER,member?.password?.split('.')[0] || 'qcell');
      if(!member?.password||!equal(candidate,member.password)) fail('E-mail ou senha inválidos.',401);
      await audit(sql,member.id,'equipe.login',member.id);
    } else if(action==='logout'){
      const cookie=request.headers.get('cookie')?.match(/(?:^|;\s*)qcell=([0-9a-f]{64})(?:;|$)/);
      if(cookie) await sql`DELETE FROM sessions WHERE token=${await digest(cookie[1])}`;
      return json({ok:true},{headers:{'set-cookie':sessionHeader('',0)}});
    } else fail('Endereço inválido.',404);
    const raw=token();
    await sql`INSERT INTO sessions(token,member,expires) VALUES(${await digest(raw)},${member.id},now()+interval '12 hours')`;
    return json({ok:true},{headers:{'set-cookie':sessionHeader(raw)}});
  }
  if(area!=='admin') fail('Endereço inválido.',404);
  const cookie=request.headers.get('cookie')?.match(/(?:^|;\s*)qcell=([0-9a-f]{64})(?:;|$)/);
  if(!cookie) fail('Entre na sua conta.',401);
  const [member]=await sql`SELECT m.id,m.name,m.email,m.role FROM sessions s JOIN members m ON m.id=s.member
    WHERE s.token=${await digest(cookie[1])} AND s.expires>now() AND m.active`;
  if(!member) fail('Sessão encerrada. Entre novamente.',401);
  await sql`UPDATE members SET last_seen=now() WHERE id=${member.id} AND (last_seen IS NULL OR last_seen<now()-interval '1 minute')`;
  if(action==='session' && get) return json(member);
  if(action==='orders'){
    if(get&&url.searchParams.get('view')==='kanban') return json(await ordersBoard(sql,url.searchParams));
    if(get) return json(await sql`SELECT l.id,l.customer,l.city,l.items,l.subtotal,l.discount,l.coupon,l.state,l.created,s.name AS seller_name
      FROM leads l JOIN sellers s ON s.id=l.seller ORDER BY l.created DESC LIMIT 200`);
    requireRole(member,[...managers,'vendedor','suporte']);
    const b=await body();
    const state=choice(b.state,states);
    if(state==='vendido') requireRole(member,[...managers,'vendedor']);
    await sql`SELECT update_lead(${uuid(rawId)}::uuid,${state},${member.id}::bigint)`;
    return json({ok:true});
  }
  if(action==='sold-items'&&get){
    requireRole(member,['dono']);
    return json(await soldItemsReport(sql,url.searchParams));
  }
  if(action==='dashboard' && get){
    if(url.searchParams.has('period')) return json(await dashboardReport(sql,url.searchParams));
    const [events,leads,sellers]=await sql.transaction([
      sql`SELECT created::date::text AS day,kind,count(*)::int AS count FROM events WHERE created>=current_date-29 GROUP BY 1,2 ORDER BY 1`,
      sql`SELECT created::date::text AS day,count(*)::int AS leads,count(*) FILTER(WHERE coupon IS NOT NULL)::int AS coupons,
        count(*) FILTER(WHERE state='vendido')::int AS sold FROM leads WHERE created>=current_date-29 GROUP BY 1 ORDER BY 1`,
      sql`SELECT s.name,count(l.id)::int AS leads,count(l.id) FILTER(WHERE l.state='vendido')::int AS sold
        FROM sellers s LEFT JOIN leads l ON l.seller=s.id GROUP BY s.id ORDER BY leads DESC`
    ]);
    return json({events,leads,sellers});
  }
  if(action==='team'){
    requireRole(member,['dono']);
    if(get) return json(await sql`SELECT id,name,email,role,active,last_seen,password IS NOT NULL AS ready FROM members ORDER BY id`);
    const b=await body();
    const raw=token(), hash=await digest(raw);
    if(!rawId){
      const [target]=await sql`WITH added AS (
        INSERT INTO members(name,email,role) VALUES(${required(b.name,100)},${email(b.email)},${choice(b.role,roles)}) RETURNING id
      ), invite AS (
        INSERT INTO access_links(token,member,expires) SELECT ${hash},id,now()+interval '48 hours' FROM added
      ), logged AS (INSERT INTO audit(actor,action,target) SELECT ${member.id},'equipe.convidar',id::text FROM added)
      SELECT id FROM added`;
      return json({id:target.id,link:url.origin+'/admin.html#convite='+raw});
    }
    const target=id(rawId);
    const [person]=await sql`SELECT id FROM members WHERE id=${target} AND role<>'dono'`;
    if(!person) fail('Membro inválido.',404);
    if(b.reset===true){
      await sql.transaction([
        sql`UPDATE members SET password=NULL WHERE id=${target}`,
        sql`DELETE FROM sessions WHERE member=${target}`,
        sql`DELETE FROM access_links WHERE member=${target}`,
        sql`INSERT INTO access_links(token,member,expires) VALUES(${hash},${target},now()+interval '48 hours')`,
        audit(sql,member.id,'equipe.redefinir',target)
      ]);
      return json({link:url.origin+'/admin.html#convite='+raw});
    }
    await sql.transaction([
      sql`UPDATE members SET active=${b.active===true},role=${choice(b.role,roles)} WHERE id=${target}`,
      sql`DELETE FROM sessions WHERE member=${target}`,
      audit(sql,member.id,'equipe.atualizar',target)
    ]);
    return json({ok:true});
  }
  requireRole(member,managers);
  if(action==='media' && !get){
    const format=request.headers.get('content-type');
    const length=Number(request.headers.get('content-length'));
    if(!motionMediaTypes[format]||!length||length>20*1024*1024) fail('Envie JPG, PNG, WebP ou GLB de até 20 MB.');
    const bytes=await request.arrayBuffer();
    if(bytes.byteLength!==length) fail('Tamanho de arquivo inválido.');
    const magic=hex(bytes.slice(0,12));
    const valid=(format==='image/jpeg'&&magic.startsWith('ffd8ff'))||(format==='image/png'&&magic.startsWith('89504e470d0a1a0a'))||
      (format==='image/webp'&&magic.startsWith('52494646')&&magic.endsWith('57454250'))||
      (format==='model/gltf-binary'&&magic.startsWith('676c5446'));
    if(!valid) fail('O conteúdo não corresponde ao tipo do arquivo.');
    const key=crypto.randomUUID()+'.'+motionMediaTypes[format];
    await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:format}});
    await audit(sql,member.id,'arquivo.enviar',key);
    return json({url:'/media/'+key});
  }
  if(action==='products'){
    if(get) return json(await sql`SELECT * FROM products ORDER BY id`);
    const b=await body();
    const target=rawId?id(rawId):null;
    if(b.delta!=null && target){
      const delta=int(b.delta,-1,1);
      const [changed]=await sql.transaction([sql`UPDATE products SET stock=coalesce(stock,0)+${delta}::int
        WHERE id=${target} AND coalesce(stock,0)+${delta}::int BETWEEN 0 AND 100000 RETURNING id`,
        audit(sql,member.id,'aparelho.estoque',target)]);
      if(!changed.length) fail('A quantidade de estoque não pôde ser alterada.',409);
    } else if(b.archive===true && target){
      await sql.transaction([sql`UPDATE products SET active=false WHERE id=${target}`,audit(sql,member.id,'aparelho.arquivar',target)]);
    } else {
      const [name,brand,condition,price,old,installments,stock,active,details]=productInput(b);
      const mutation=target?sql`UPDATE products SET name=${name},brand=${brand},condition=${condition},price=${price},old_price=${old},
        installments=${installments},stock=${stock},active=${active},details=${details}::jsonb WHERE id=${target} RETURNING id`:
        sql`INSERT INTO products(name,brand,condition,price,old_price,installments,stock,active,details)
          VALUES(${name},${brand},${condition},${price},${old},${installments},${stock},${active},${details}::jsonb) RETURNING id`;
      const [changed]=await sql.transaction([mutation,audit(sql,member.id,'aparelho.salvar',target||name)]);
      if(!changed.length) fail('Aparelho não encontrado.',404);
    }
    return json({ok:true});
  }
  if(action==='coupons'){
    if(get) return json(await sql`SELECT * FROM coupons ORDER BY code`);
    const b=await body(), key=code(b.code);
    if(!/^[A-Z0-9_-]{2,32}$/.test(key)) fail('Código inválido.');
    const kind=choice(b.kind,['percent','fixed']);
    const expires=b.expires?new Date(b.expires):null;
    if(expires&&Number.isNaN(expires.valueOf())) fail('Validade inválida.');
    await sql.transaction([sql`INSERT INTO coupons(code,kind,amount,expires,active,max_uses,minimum,product,category)
      VALUES(${key},${kind},${int(b.amount,1,kind==='percent'?100:10000000)},${expires?.toISOString()||null},${b.active!==false},
        ${optional(b.max_uses,1,100000)},${int(b.minimum||0,0,100000000)},${optional(b.product,1,Number.MAX_SAFE_INTEGER)},
        ${b.category?choice(b.category,['Lacrado','Seminovo']):null})
      ON CONFLICT(code) DO UPDATE SET kind=excluded.kind,amount=excluded.amount,expires=excluded.expires,active=excluded.active,
        max_uses=excluded.max_uses,minimum=excluded.minimum,product=excluded.product,category=excluded.category`,
      audit(sql,member.id,'cupom.salvar',key)]);
    return json({ok:true});
  }
  if(action==='sellers'){
    if(get) return json(await sql`SELECT s.*,(SELECT count(*)::int FROM leads WHERE seller=s.id) AS leads FROM sellers s ORDER BY sort_order,id`);
    const b=await body(), target=rawId?id(rawId):null, phone=required(b.phone,30).replace(/\D/g,'');
    if(!/^55\d{10,11}$/.test(phone)) fail('Informe o WhatsApp com 55 e DDD.');
    const name=required(b.name,100), photo=media(b.photo), active=b.active!==false,
      order=int(b.sort_order,0,100000), starts=int(b.starts,0,1439), ends=int(b.ends,0,1439);
    await sql.transaction([target?
      sql`UPDATE sellers SET name=${name},photo=${photo},phone=${phone},active=${active},sort_order=${order},
        starts=${starts},ends=${ends} WHERE id=${target}`:
      sql`INSERT INTO sellers(name,photo,phone,active,sort_order,starts,ends) VALUES(${name},${photo},${phone},${active},${order},${starts},${ends})`,
    audit(sql,member.id,'vendedor.salvar',target||name)]);
    return json({ok:true});
  }
  if(action==='settings'){
    if(get) return json((await sql`SELECT * FROM settings WHERE id=1`)[0]);
    const b=await body();
    await sql.transaction([sql`UPDATE settings SET featured=${optional(b.featured,1,Number.MAX_SAFE_INTEGER)},
      title=${required(b.title,120)},subtitle=${required(b.subtitle,280)},banner=${media(b.banner)},
      instagram=${media(b.instagram)},message=${required(b.message,500)} WHERE id=1`,
    audit(sql,member.id,'loja.configurar',1)]);
    return json({ok:true});
  }
  if(action==='audit' && get) return json(await sql`SELECT a.*,m.name FROM audit a LEFT JOIN members m ON a.actor=m.id ORDER BY a.id DESC LIMIT 100`);
  fail('Endereço inválido.',404);
}

export function createWorker(connect = env => env.DATABASE_URL && neon(env.DATABASE_URL)){
  return {async fetch(request, env){
    const path=new URL(request.url).pathname;
    try {
      if(path.startsWith('/media/')){
        const key=path.slice(7);
        if(!/^[\w-]+\.(jpg|png|webp|glb)$/.test(key)) return new Response(null,{status:404});
        const object=await env.MEDIA.get(key);
        if(!object) return new Response(null,{status:404});
        const headers=new Headers({'cache-control':'public, max-age=86400','x-content-type-options':'nosniff'});
        object.writeHttpMetadata(headers);
        return new Response(request.method==='HEAD'?null:object.body,{headers});
      }
      if(path.startsWith('/api/')){
        const sql=connect(env);
        if(!sql) fail('Banco de dados da Qcell ainda não configurado.',503);
        return await api(request,env,sql);
      }
      return env.ASSETS.fetch(request);
    } catch(error){
      if(error.status || error.code==='P0001') return json({error:error.message},{status:error.status||400});
      if(['23503','23505','23514'].includes(error.code)) return json({error:'Confira os dados. Há um conflito com um cadastro existente.'},{status:409});
      console.error('Qcell:',error.code||error.name);
      return json({error:'A Qcell não conseguiu concluir a operação.'},{status:500});
    }
  }};
}

export default createWorker();
