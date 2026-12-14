import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { extname, resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { createWorker } from '../src/worker.mjs';

const port=Number(process.env.QCELL_PORT||8787);
if(!Number.isInteger(port)||port<1||port>65535) throw new Error('Porta local inválida.');
const base=`http://localhost:${port}`;
const allowedHosts=new Set([`localhost:${port}`,`127.0.0.1:${port}`,`[::1]:${port}`]);
const stateDir=resolve(process.env.QCELL_LOCAL_STATE||'.qcell-local');
const configPath=resolve(stateDir,'secrets.json');
const mediaDir=resolve(stateDir,'media');
const staticRoot=resolve('dist');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
  '.js':'application/javascript; charset=utf-8','.jpg':'image/jpeg','.png':'image/png',
  '.webp':'image/webp','.svg':'image/svg+xml','.glb':'model/gltf-binary'};

await mkdir(mediaDir,{recursive:true});
try {
  await writeFile(configPath,JSON.stringify({
    BOOTSTRAP_TOKEN:process.env.QCELL_FIRST_ACCESS||randomBytes(24).toString('base64url'),
    AUTH_PEPPER:randomBytes(32).toString('hex')
  }),{flag:'wx',mode:0o600});
} catch(error) {
  if(error.code!=='EEXIST') throw error;
}
const secrets=JSON.parse(await readFile(configPath,'utf8'));
const db=await PGlite.create(resolve(stateDir,'postgres'));
await db.exec(await readFile('db/schema.sql','utf8'));
const [{count}]=(await db.query('SELECT count(*)::int FROM products')).rows;
if(count===0){
  const seed=spawnSync(process.execPath,['scripts/import-catalog.mjs'],{encoding:'utf8'});
  if(seed.error) throw seed.error;
  if(seed.status!==0) throw new Error(seed.stderr);
  await db.exec(seed.stdout);
}

function sql(parts,...args){
  const source=parts.reduce((query,part,index)=>query+(index?'$'+index:'')+part,'');
  return {
    source,args,
    then:(resolveQuery,reject)=>db.query(source,args).then(result=>result.rows).then(resolveQuery,reject)
  };
}
sql.transaction=queries=>db.transaction(async tx=>{
  const results=[];
  for(const query of queries) results.push((await tx.query(query.source,query.args)).rows);
  return results;
});

async function asset(request){
  if(!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405});
  const pathname=decodeURIComponent(new URL(request.url).pathname);
  const name=pathname==='/'?'index.html':pathname.slice(1);
  if(!/^[\w .-]+$/.test(name)||!types[extname(name)]) return new Response(null,{status:404});
  try {
    const data=await readFile(resolve(staticRoot,name));
    return new Response(request.method==='HEAD'?null:data,{headers:{
      'content-type':types[extname(name)],'x-content-type-options':'nosniff','cache-control':'no-store'
    }});
  } catch(error) {
    if(error.code==='ENOENT') return new Response(null,{status:404});
    throw error;
  }
}

const env={
  ...secrets,
  ASSETS:{fetch:asset},
  MEDIA:{
    async put(key,bytes){await writeFile(resolve(mediaDir,key),new Uint8Array(bytes));},
    async get(key){
      try {
        const body=await readFile(resolve(mediaDir,key));
        return {body,writeHttpMetadata(headers){headers.set('content-type',types[extname(key)]);}};
      } catch(error) {
        if(error.code==='ENOENT') return null;
        throw error;
      }
    }
  }
};
const worker=createWorker(()=>sql);
function handle(request,response){
  const host=request.headers.host;
  if(!allowedHosts.has(host)||!request.url?.startsWith('/')||request.url.startsWith('//')){
    response.writeHead(400).end();
    return;
  }
  const method=request.method;
  const options={method,headers:new Headers(request.headers)};
  options.headers.set('CF-Connecting-IP','127.0.0.1');
  if(!['GET','HEAD'].includes(method)){
    options.body=Readable.toWeb(request);
    options.duplex='half';
  }
  return worker.fetch(new Request('http://'+host+request.url,options),env).then(async reply=>{
    response.writeHead(reply.status,Object.fromEntries(reply.headers));
    if(reply.body) await pipeline(Readable.fromWeb(reply.body),response);
    else response.end();
  });
}
// Bind solely to loopback, including IPv6 for browsers that prefer it for localhost.
const servers=[];
for(const host of ['127.0.0.1','::1']){
  const server=createServer((request,response)=>{
    Promise.resolve().then(()=>handle(request,response)).catch(error=>{
      console.error('Qcell local:',error.code||error.name);
      if(!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  try {
    await new Promise((done,fail)=>{
      server.once('error',fail);
      server.listen(port,host,done);
    });
    servers.push(server);
  } catch(error) {
    if(host!=='::1'||!['EADDRNOTAVAIL','EAFNOSUPPORT'].includes(error.code)) throw error;
  }
}
console.log(`Qcell local disponível em ${base}/admin.html`);
async function stop(){
  await Promise.all(servers.map(server=>new Promise(done=>server.close(done))));
  await db.close();
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
