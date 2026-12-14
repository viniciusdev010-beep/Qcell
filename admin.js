'use strict';
const app=document.querySelector('#app'), statusLine=document.querySelector('#status'), account=document.querySelector('#account');
const e=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const brl=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value/100);
const money=value=>value==null?'':(value/100).toFixed(2).replace('.',',');
function cents(value){
  if(value==='') return '';
  const m=String(value).trim().match(/^(\d+)(?:[,.](\d{1,2}))?$/);
  if(!m) throw new Error('Use valores como 4999,90.');
  return Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));
}
const date=value=>value?new Date(value).toLocaleString('pt-BR'):'—';
const localDate=value=>{
  if (!value) return '';
  const d=new Date(value);
  return new Date(d.valueOf()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
};
const field=(label,name,value='',props='')=>`<label>${label}<input name="${name}" value="${e(value)}" ${props}></label>`;
const area=(label,name,value='')=>`<label class="qcell-wide">${label}<textarea rows="3" name="${name}">${e(value)}</textarea></label>`;
const check=(label,name,value=true)=>`<label><input type="checkbox" name="${name}" ${value?'checked':''}> ${label}</label>`;
const opts=(label,name,values,current)=>`<label>${label}<select name="${name}">${values.map(v=>{
  const [value,display]=Array.isArray(v)?v:[v,v];
  return `<option value="${e(value)}" ${String(value)===String(current)?'selected':''}>${e(display)}</option>`;
}).join('')}</select></label>`;
const list=items=>'<div class="qcell-list">'+(items.join('')||'<p>Nenhum registro.</p>')+'</div>';
const row=(title,summary,body)=>`<details class="qcell-row"><summary><strong>${e(title)}</strong> <small>${e(summary)}</small></summary>${body}</details>`;
const form=(key,id,fields,label='Salvar')=>`<form data-type="${key}" data-id="${id||''}" class="qcell-grid" style="margin-top:1rem">${fields}
  <div class="qcell-wide qcell-actions"><button class="primary">${label}</button></div></form>`;
const photoControl=(target,label)=>`<label>${label}<input type="file" data-upload="${target}" accept="${target==='model'?'.glb':'image/jpeg,image/png,image/webp'}"></label>`;
const roles=['admin','gerente','vendedor','suporte','leitura'];
const states=['novo','em atendimento','vendido','perdido'];
const adminRoles=['dono','admin','gerente'];
let member, tab='dashboard', sequence=0;

async function call(path,body,upload){
  const init={};
  if(body!==undefined){init.method='POST';init.body=upload?body:JSON.stringify(body);init.headers={'content-type':upload||'application/json'};}
  const res=await fetch('/api/'+path,init);
  const data=await res.json().catch(()=>({error:'Abra o painel pelo servidor da Qcell.'}));
  if(!res.ok||data.error) throw Object.assign(new Error(data.error||'A operação falhou.'),{status:res.status});
  return data;
}
function productForm(p={}){
  const d=p.details||{};
  const variants=d.variants?.map(v=>[v.color,v.storage,money(v.price)].join(' | ')).join('\n');
  return form('products',p.id,`
    ${field('Modelo','name',p.name,'required')}${field('Marca','brand',p.brand,'required')}
    ${opts('Condição','condition',['Lacrado','Seminovo'],p.condition)}
    ${field('Preço à vista (R$)','price',money(p.price),'required inputmode="decimal"')}
    ${field('Preço anterior (R$)','old_price',money(p.old_price),'inputmode="decimal"')}
    ${field('Parcelas','installments',p.installments??12,'type="number" min="1" max="24" required')}
    ${field('Unidades em estoque','stock',p.stock??(p.id?'':1),'type="number" min="0" placeholder="Sem contagem"')}
    ${field('Selo','badge',d.badge)}${check('Visível no catálogo','active',p.active!==false)}
    ${field('Tela','screen',d.screen)}${field('Câmera','camera',d.camera)}${field('Processador','chip',d.chip)}
    ${area('Variações, uma por linha. Cor | Capacidade | Preço em R$', 'variants',variants)}
    ${area('Descrição','description',d.description)}${area('Garantia','warranty',d.warranty)}
    ${area('Fotos da galeria, um endereço por linha','gallery',d.gallery?.join('\n'))}
    ${photoControl('gallery','Enviar foto')}${field('Modelo 3D (GLB)','model',d.model)}${photoControl('model','Enviar GLB')}`);
}
const time=n=>[Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':');
const minutes=value=>{const [h,m]=value.split(':').map(Number);return h*60+m;};
async function panels(name){
  const data=await call('admin/'+name);
  if(name==='products') {
    const total=data.reduce((n,p)=>n+(p.stock||0),0);
    const missing=data.filter(p=>p.stock==null).length;
    return `<h1>Aparelhos</h1><p>${total} unidades cadastradas · ${missing} modelos sem contagem</p>`+
      row('Cadastrar aparelho','',productForm())+list(data.map(p=>`<div class="qcell-row">
        <div class="qcell-inline"><strong>${e(p.name)}</strong>
          <div class="qcell-actions">
            <button data-stock="-1" data-product="${p.id}" aria-label="Retirar uma unidade de ${e(p.name)}" ${p.stock>0?'':'disabled'}>−</button>
            <span>${p.stock==null?'Sem contagem':p.stock+' un.'}</span>
            <button data-stock="1" data-product="${p.id}" aria-label="Adicionar uma unidade de ${e(p.name)}">+</button>
          </div>
        </div>
        <details><summary>${p.active?'Editar aparelho':'Editar aparelho arquivado'}</summary>${productForm(p)}
          ${p.active?form('archive',p.id,'','Arquivar aparelho'):''}</details></div>`));
  }
  if(name==='coupons'){
    const products=await call('admin/products');
    const edit=(c={})=>form('coupons','',`${field('Código','code',c.code,c.code?'readonly':'required')}
      ${opts('Tipo','kind',[['percent','Porcentagem'],['fixed','Valor em R$']],c.kind)}
      ${field('Valor ou porcentagem','amount',c.kind==='fixed'?money(c.amount):c.amount,'required')}
      ${field('Válido até','expires',localDate(c.expires),'type="datetime-local"')}
      ${field('Limite de usos','max_uses',c.max_uses,'type="number" min="1"')}
      ${field('Pedido mínimo (R$)','minimum',money(c.minimum))}
      ${opts('Aparelho','product',[['','Todos'],...products.map(p=>[p.id,p.name])],c.product??'')}
      ${opts('Condição','category',[['','Todas'],'Lacrado','Seminovo'],c.category??'')}
      ${check('Ativo','active',c.active!==false)}`);
    return '<h1>Cupons</h1>'+row('Criar cupom','',edit())+list(data.map(c=>row(c.code,c.uses+' usos · '+(c.active?'Ativo':'Desativado'),edit(c))));
  }
  if(name==='sellers'){
    const edit=(s={})=>form('sellers',s.id,`${field('Nome','name',s.name,'required')}
      ${field('WhatsApp com 55 e DDD','phone',s.phone,'type="tel" required')}
      ${field('Foto','photo',s.photo)}${photoControl('photo','Enviar foto')}
      ${field('Ordem no rodízio','sort_order',s.sort_order??0,'type="number" min="0" required')}
      ${field('Início (Brasília)','starts',time(s.starts??0),'type="time" required')}
      ${field('Fim (mesmo horário indica dia inteiro)','ends',time(s.ends??0),'type="time" required')}
      ${check('Disponível','active',s.active!==false)}`);
    return '<h1>Vendedores</h1>'+row('Cadastrar vendedor','',edit())+
      list(data.map(s=>row(s.name,s.leads+' pedidos · '+(s.active?'Ativo':'Desativado'),edit(s))));
  }
  if(name==='orders'){
    const writable=[...adminRoles,'vendedor','suporte'].includes(member.role);
    return '<h1>Pedidos pelo WhatsApp</h1>'+list(data.map(l=>row(l.customer+' · '+l.city,
      l.state+' · '+l.seller_name+' · '+date(l.created),
      '<p>'+l.items.map(x=>e(x.qty+' × '+x.name+' · '+x.color+' · '+x.storage)).join('<br>')+'</p>'+
      '<p>'+e(brl(l.subtotal-l.discount))+(l.coupon?' · cupom '+e(l.coupon):'')+'</p>'+
      (writable&&l.state!=='vendido'?form('orders',l.id,opts('Status','state',member.role==='suporte'?states.filter(s=>s!=='vendido'):states,l.state),
        'Atualizar pedido'):''))));
  }
  if(name==='team'){
    const invite=form('team','',field('Nome','name','','required')+field('E-mail','email','','type="email" required')+opts('Papel','role',roles),'Gerar convite');
    return '<h1>Equipe</h1><p id="accessLink"></p>'+row('Convidar membro','',invite)+list(data.map(m=>{
      const online=m.active&&m.last_seen&&Date.now()-new Date(m.last_seen).valueOf()<5*60000;
      const details='<p>'+e(m.email)+' · Última atividade '+e(date(m.last_seen))+'</p>';
      const edit=m.role==='dono'?'':form('team',m.id,opts('Papel','role',roles,m.role)+check('Acesso ativo','active',m.active))+
        form('reset',m.id,'','Gerar link de redefinição');
      return row(m.name,m.role+' · '+(online?'Online':m.active?'Offline':'Suspenso'),details+edit);
    }));
  }
  if(name==='settings'){
    const products=await call('admin/products');
    return '<h1>Configurações da loja</h1>'+form('settings','',`
      ${opts('Aparelho em destaque','featured',[['','Automático'],...products.map(p=>[p.id,p.name])],data.featured??'')}
      ${field('Título','title',data.title,'required')}${field('Banner','banner',data.banner)}
      ${photoControl('banner','Enviar banner')}${area('Texto do destaque','subtitle',data.subtitle)}
      ${field('Instagram','instagram',data.instagram)}${area('Mensagem inicial do WhatsApp','message',data.message)}`);
  }
  if(name==='audit') return '<h1>Auditoria</h1>'+list(data.map(a=>row(a.action,date(a.created),'<p>'+e(a.name||'Sistema')+' · '+e(a.target)+'</p>')));
  const visits=data.events.filter(r=>r.kind==='visita').reduce((n,r)=>n+r.count,0);
  const clicks=data.events.filter(r=>r.kind==='produto').reduce((n,r)=>n+r.count,0);
  const totals=data.leads.reduce((acc,r)=>({leads:acc.leads+r.leads,sold:acc.sold+r.sold,coupons:acc.coupons+r.coupons}),{leads:0,sold:0,coupons:0});
  const metrics=[['Visitas',visits],['Aberturas de produto',clicks],['Pedidos',totals.leads],
    ['Cupons usados',totals.coupons],['Conversão',totals.leads?(100*totals.sold/totals.leads).toFixed(1)+'%':'0%']];
  const days=[...new Set([...data.events,...data.leads].map(x=>x.day))].sort();
  return '<h1>Últimos 30 dias</h1><div class="qcell-grid">'+metrics.map(([label,value])=>
    `<div class="qcell-row">${label}<div class="qcell-metric">${value}</div></div>`).join('')+'</div>'+
    `<h2 style="margin-top:1.25rem">Atividade por dia</h2>${days.length?`<label>Indicador <select id="metric">
    <option value="visita">Visitas</option><option value="produto">Aberturas de produto</option><option value="leads">Pedidos</option><option value="sold">Vendas</option></select></label>
    <div class="qcell-list">${days.map(day=>{
      const count=kind=>data.events.find(v=>v.day===day&&v.kind===kind)?.count||0;
      const lead=data.leads.find(x=>x.day===day)||{};
      return `<div class="qcell-row metric-day" data-visita="${count('visita')}" data-produto="${count('produto')}" data-leads="${lead.leads||0}" data-sold="${lead.sold||0}">
        <label>${e(day.split('-').reverse().join('/'))} <span>${count('visita')}</span><meter class="qcell-bar" min="0" max="${Math.max(1,visits)}" value="${count('visita')}"></meter></label></div>`;
    }).join('')}</div>`:'<p>Ainda sem atividade registrada.</p>'}`+
    '<h2>Desempenho por vendedor</h2>'+list(data.sellers.map(s=>'<div class="qcell-row">'+e(s.name)+' · '+s.leads+' pedidos · '+s.sold+' vendas</div>'));
}

async function show(next){
  const current=++sequence;
  tab=next;
  const tabs=[['dashboard','Resumo'],['orders','Pedidos']];
  if(adminRoles.includes(member.role)) tabs.push(['products','Aparelhos'],['coupons','Cupons'],['sellers','Vendedores'],['settings','Loja'],['audit','Auditoria']);
  if(member.role==='dono') tabs.push(['team','Equipe']);
  const nav='<nav aria-label="Painel" class="qcell-nav qcell-actions">'+tabs.map(([key,label])=>
    `<button data-tab="${key}" aria-current="${key===tab}">${label}</button>`).join('')+'</nav>';
  app.innerHTML=nav+'<section class="qcell-panel" aria-busy="true">Carregando…</section>';
  try {
    const view=await panels(tab);
    if(current===sequence) app.innerHTML=nav+'<section class="qcell-panel">'+view+'</section>';
  } catch(error) {
    if(current===sequence) app.innerHTML=nav+'<p role="alert">'+e(error.message)+'</p>';
  }
}
function login(mode='login'){
  const params=new URLSearchParams(location.hash.slice(1));
  const invite=params.get('convite');
  if(invite) mode='activate';
  app.innerHTML=`<section class="qcell-login qcell-grid">
    <div><h1>Qcell</h1><p class="qcell-muted">Painel da equipe</p><img src="iphone 17 pro max.jpg" alt="Smartphone em destaque"></div>
    <div class="qcell-panel"><h2>${mode==='setup'?'Primeiro acesso':invite?'Definir senha':'Entrar na Qcell'}</h2>
    ${form('auth-'+mode,'',`${invite?'':field('E-mail','email','','type="email" required autocomplete="username"')}
      ${mode==='setup'?field('Código de configuração','token','','type="password" required'):''}
      ${field('Senha','password','',`type="password" required autocomplete="${mode==='login'?'current-password':'new-password'}"`) }`,mode==='login'?'Entrar':'Salvar senha')}
    ${invite?'':`<p><button type="button" data-login="${mode==='setup'?'login':'setup'}">${mode==='setup'?'Voltar para o login':'Primeiro acesso do dono'}</button></p>`}</div></section>`;
}
async function init(){
  try {
    if(location.protocol==='file:'){
      app.innerHTML='<section class="qcell-panel" style="margin-top:1.5rem"><h1>Abra o painel pelo servidor</h1><p>O primeiro acesso precisa de uma conexão com o banco da Qcell.</p><a href="http://localhost:8787/admin.html#primeiro-acesso">Abrir painel local da Qcell</a></section>';
      return;
    }
    if(location.hash.startsWith('#convite=')) return login();
    member=await call('admin/session');
    account.innerHTML=e(member.name)+' <button data-logout>Sair</button>';
    await show('dashboard');
  } catch(error){
    login(location.hash==='#primeiro-acesso'?'setup':'login');
    if(error.status!==401) statusLine.textContent=error.message;
  } finally { app.setAttribute('aria-busy','false'); }
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!button) return;
  if(button.dataset.tab){statusLine.textContent='';await show(button.dataset.tab);}
  if(button.dataset.login){statusLine.textContent='';login(button.dataset.login);}
  if(button.dataset.stock){
    button.disabled=true;
    try{
      await call('admin/products/'+button.dataset.product,{delta:Number(button.dataset.stock)});
      if(tab==='products') await show(tab);
      statusLine.textContent='Estoque atualizado.';
    }catch(error){statusLine.textContent=error.message;button.disabled=false;}
  }
  if(button.hasAttribute('data-logout')){
    try {await call('auth/logout',{});location.reload();}
    catch(error){statusLine.textContent=error.message;}
  }
});
app.addEventListener('change',async event=>{
  const input=event.target;
  if(input.id==='metric'){
    const bars=[...app.querySelectorAll('.metric-day')], max=Math.max(1,...bars.map(x=>Number(x.dataset[input.value])));
    for(const bar of bars){
      bar.querySelector('span').textContent=bar.dataset[input.value];
      const meter=bar.querySelector('meter');
      meter.max=max;meter.value=Number(bar.dataset[input.value]);
    }
  }
  if(!input.dataset.upload||!input.files[0]) return;
  const file=input.files[0], field=input.form.elements[input.dataset.upload];
  input.disabled=true;
  const save=input.form.querySelector('button[type=submit],button:not([type])');
  save.disabled=true;
  try {
    const result=await call('admin/media',file,input.dataset.upload==='model'?'model/gltf-binary':file.type);
    field.value=(input.dataset.upload==='gallery'&&field.value?field.value+'\n':'')+result.url;
    statusLine.textContent='Arquivo enviado. Salve o cadastro para usar a mídia.';
  } catch(error){statusLine.textContent=error.message;}
  finally {input.value='';input.disabled=false;save.disabled=false;}
});
app.addEventListener('submit',async event=>{
  const node=event.target;
  if(!node.dataset.type) return;
  event.preventDefault();
  const key=node.dataset.type, id=node.dataset.id;
  const data=Object.fromEntries(new FormData(node));
  for(const checkbox of node.querySelectorAll('input[type=checkbox]')) data[checkbox.name]=checkbox.checked;
  if((key==='archive'||key==='reset')&&!confirm(key==='archive'?'Arquivar este aparelho?':'Gerar um link e encerrar as sessões deste membro?')) return;
  const button=event.submitter;
  if(button) button.disabled=true;
  try {
    if(key.startsWith('auth-')){
      if(key==='auth-activate') data.token=new URLSearchParams(location.hash.slice(1)).get('convite');
      await call('auth/'+key.slice(5),data);
      history.replaceState(null,'',location.pathname);
      location.reload();
      return;
    }
    if(key==='products'){
      data.price=cents(data.price);data.old_price=cents(data.old_price);
      data.gallery=data.gallery.split('\n').map(x=>x.trim()).filter(Boolean);
      data.variants=data.variants.split('\n').filter(x=>x.trim()).map(line=>{
        const [color,storage,price,...rest]=line.split('|').map(x=>x.trim());
        if(!color||!storage||!price||rest.length) throw new Error('Use Cor | Capacidade | Preço em cada variação.');
        return {color,storage,price:cents(price)};
      });
    }
    if(key==='coupons'){
      if(data.kind==='fixed') data.amount=cents(data.amount);
      data.minimum=cents(data.minimum);
      if(data.expires) data.expires=new Date(data.expires).toISOString();
    }
    if(key==='sellers'){data.starts=minutes(data.starts);data.ends=minutes(data.ends);}
    if(key==='archive') data.archive=true;
    if(key==='reset') data.reset=true;
    const parent={archive:'products',reset:'team'}[key]||key;
    const current=tab;
    const result=await call('admin/'+parent+(id?'/'+id:''),data);
    if(tab===current) await show(tab);
    statusLine.textContent='Alterações salvas.';
    if(result.link){
      const target=document.querySelector('#accessLink')||statusLine;
      target.innerHTML=`<label>Link de acesso válido por 48 horas<input readonly value="${e(result.link)}"></label>`;
      target.querySelector('input').select();
    }
  } catch(error){statusLine.textContent=error.message;}
  finally {if(button) button.disabled=false;}
});
init();
