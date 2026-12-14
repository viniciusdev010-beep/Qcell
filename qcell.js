'use strict';
const qcellOnline=location.protocol!=='file:';
const qcellFilters={price:'',memory:''};
let qcellReady=false;
let qcellCheckout;
let qcellModelScript;
const qcellEl=id=>document.getElementById(id);
async function qcellApi(endpoint,data){
  const response=await fetch('/api/'+endpoint,data===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  const value=await response.json();
  if(!response.ok) throw new Error(value.error||'Não foi possível concluir.');
  return value;
}
const qcellEvent=(kind,id)=>{if(qcellReady) qcellApi('event',{kind,id}).catch(()=>{});};
const qcellFiltersMatch=p=>(!qcellFilters.price||p.basePrice<=Number(qcellFilters.price))&&
  (!qcellFilters.memory||p.storages.some(s=>s.size===qcellFilters.memory));
function qcellPrice(product,color,storage){
  if(product.variants) return product.variants.find(v=>v.color===color&&v.storage===storage.size)?.price/100;
  return product.basePrice+storage.priceModifier;
}
function qcellProduct(p){
  const d=p.details, variants=d.variants;
  const cheapest=variants.reduce((best,v)=>best.price<=v.price?best:v);
  const colors=[...new Set([cheapest.color,...variants.map(v=>v.color)])].map(name=>({name,hex:'#45678d'}));
  const storages=[...new Set([cheapest.storage,...variants.map(v=>v.storage)])].map(size=>({size}));
  return {id:Number(p.id),name:p.name,brand:p.brand,condition:p.condition,stock:p.stock,variants,colors,storages,
    defaultStorage:cheapest.storage,basePrice:cheapest.price/100,oldPrice:p.old_price==null?null:p.old_price/100,
    installments:p.installments, image:d.gallery?.[0]||'telefone.svg', gallery:d.gallery||[], model:d.model,batteryHealth:d.batteryHealth,
    fallbackImage:'telefone.svg', description:d.description||'', warranty:d.warranty||'', screen:d.screen||'Consulte',
    chip:d.chip||'Consulte', camera:d.camera||'Consulte', discountBadge:d.badge||''};
}
function qcellDetail(p){
  qcellEvent('produto',p.id);
  const gallery=qcellEl('qcellGallery');
  gallery.replaceChildren();
  for(const source of p.gallery||[]){
    const button=document.createElement('button'), img=new Image();
    button.type='button';img.src=source;img.alt='Ver foto '+(gallery.children.length+1)+' de '+p.name;
    button.append(img);button.addEventListener('click',()=>{qcellEl('modalImage').src=source;});
    gallery.append(button);
  }
  const warranty=qcellEl('qcellWarranty');
  warranty.textContent=p.warranty?'Garantia '+p.warranty:'Consulte as condições de garantia com a loja.';
  const share=qcellEl('qcellShare');
  share.hidden=!qcellOnline;
  share.href='?aparelho='+p.id;
}
function qcellSelectColor(){
  if(!currentModalProduct.variants) return;
  const p=currentModalProduct, color=p.colors[selectedColorIndex].name;
  const first=p.variants.find(v=>v.color===color);
  if(!p.variants.some(v=>v.color===color&&v.storage===p.storages[selectedStorageIndex]?.size)){
    selectedStorageIndex=p.storages.findIndex(s=>s.size===first.storage);
  }
}
function qcellHero(settings){
  const product=productsData.find(p=>p.id===Number(settings.featured))||productsData[0];
  qcellEl('qcellHeroTitle').textContent=settings.title;
  qcellEl('qcellHeroText').textContent=settings.subtitle;
  const hero=qcellEl('qcellHeroMedia');
  const image=new Image();
  image.src=settings.banner||product?.image||'iphone 17 pro max.jpg';
  image.alt=product?.name||'Qcell';
  image.onerror=()=>{image.onerror=null;image.src='telefone.svg';};
  hero.replaceChildren(image);
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    hero.onpointermove=event=>{
      if(!image.isConnected) return;
      const rect=hero.getBoundingClientRect();
      const x=(event.clientX-rect.left)/rect.width-.5, y=(event.clientY-rect.top)/rect.height-.5;
      image.style.transform='rotateX('+(-y*15)+'deg) rotateY('+(x*15)+'deg)';
    };
    hero.onpointerleave=()=>{image.style.transform='';};
    hero.onpointerup=hero.onpointerleave;
  }
  if(product?.model && !matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData){
    const observed=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting) return;
      observed.disconnect();
      qcellModelScript??=import('./model-viewer.js');
      qcellModelScript.then(()=>{
        const viewer=document.createElement('model-viewer');
        for(const [name,value] of Object.entries({
          src:product.model,poster:image.src,alt:product.name,'camera-controls':'','auto-rotate':'',
          'rotation-per-second':'24deg','touch-action':'pan-y',loading:'lazy'
        })) viewer.setAttribute(name,value);
        viewer.addEventListener('error',()=>hero.replaceChildren(image),{once:true});
        hero.replaceChildren(viewer);
      }).catch(()=>{});
    });
    observed.observe(hero);
  }
  if(product){
    qcellEl('qcellHeroName').textContent=product.name;
    qcellEl('qcellHeroPrice').textContent=formatCurrency(product.basePrice)+' à vista · '+product.installments+'× de '+formatCurrency(product.basePrice/product.installments);
    qcellEl('qcellHeroBuy').hidden=false;
    qcellEl('qcellHeroBuy').onclick=()=>openProductModal(product.id);
  }
  const social=qcellEl('qcellInstagram');
  if(settings.instagram?.startsWith('https://')){social.href=settings.instagram;social.hidden=false;}
}
function qcellOptions(){
  const memory=qcellEl('qcellMemory');
  for(const value of [...new Set(productsData.flatMap(p=>p.storages.map(s=>s.size)))].sort((a,b)=>a.localeCompare(b,'pt-BR',{numeric:true}))){
    memory.add(new Option(value,value));
  }
  for(const brand of [...new Set(productsData.map(p=>p.brand))]){
    if([...document.querySelectorAll('[data-brand]')].some(button=>button.dataset.brand===brand)) continue;
    const sample=document.querySelector('[data-brand="Motorola"]');
    const button=sample.cloneNode(false);button.removeAttribute('onclick');
    button.dataset.brand=brand;button.textContent=brand;button.addEventListener('click',()=>filterByBrand(brand));
    sample.parentElement.append(button);
  }
}
async function qcellInit(){
  for(const [id,key] of [['qcellMemory','memory'],['qcellPrice','price']]){
    qcellEl(id).addEventListener('change',event=>{qcellFilters[key]=event.target.value;renderProducts();});
  }
  if(!qcellOnline){qcellOptions();return;}
  qcellEl('qcellStoreStatus').textContent='Carregando catálogo…';
  try {
    const store=await qcellApi('catalog');
    productsData=store.products.map(qcellProduct);
    qcellReady=true;
    cart=restoreCart();
    updateCartUI();
    qcellOptions();
    qcellHero(store.settings);
    qcellEl('qcellStoreStatus').textContent='';
    renderProducts();
    if(!sessionStorage.getItem('qcell_visit')){
      qcellEvent('visita');
      sessionStorage.setItem('qcell_visit','1');
    }
    const id=Number(new URLSearchParams(location.search).get('aparelho'));
    if(id&&productsData.some(p=>p.id===id)) openProductModal(id);
  } catch(error){
    qcellEl('qcellStoreStatus').textContent='Catálogo temporariamente indisponível. '+error.message;
  }
}
function qcellCurrentItem(){
  return {id:currentModalProduct.id,color:currentModalProduct.colors[selectedColorIndex].name,
    storage:currentModalProduct.storages[selectedStorageIndex].size,qty:1};
}
async function qcellOrder(items){
  if(!qcellReady){showToast('Catálogo online indisponível.');return;}
  const dialog=qcellEl('qcellCheckout');
  const status=qcellEl('qcellCheckoutStatus'), select=qcellEl('qcellSeller'), photos=qcellEl('qcellSellerPhoto');
  const checkoutForm=qcellEl('qcellCheckoutForm'), send=qcellEl('qcellSend');
  qcellCheckout=items.length?{items,ref:crypto.randomUUID()}:null;
  checkoutForm.hidden=!qcellCheckout;
  qcellEl('qcellOpenWhatsapp').hidden=true;
  photos.hidden=true;
  status.textContent='Buscando vendedores disponíveis…';send.disabled=true;
  select.replaceChildren(new Option('Próximo vendedor disponível',''));
  if(!dialog.open) dialog.showModal();
  try {
    const sellers=await qcellApi('sellers');
    for(const seller of sellers) select.add(new Option(seller.name,seller.id));
    select.onchange=()=>{
      const seller=sellers.find(s=>String(s.id)===select.value);
      photos.hidden=!seller?.photo;
      if(seller?.photo){photos.src=seller.photo;photos.alt=seller.name;}
    };
    if(!qcellCheckout){
      status.textContent=sellers.length?'Escolha um aparelho para abrir um atendimento.':'Nenhum vendedor disponível agora.';
      return;
    }
    if(!sellers.length){status.textContent='Nenhum vendedor disponível agora.';return;}
    status.textContent='';
    send.disabled=false;
    await qcellQuote();
  } catch(error){status.textContent=error.message;}
}
async function qcellQuote(){
  const status=qcellEl('qcellCheckoutStatus');
  const button=qcellEl('qcellApplyCoupon'), send=qcellEl('qcellSend');
  button.disabled=true;send.disabled=true;
  try {
    const quote=await qcellApi('quote',{items:qcellCheckout.items,coupon:qcellEl('qcellCoupon').value});
    status.textContent='Total '+formatCurrency(quote.total/100)+(quote.discount?' · desconto '+formatCurrency(quote.discount/100):'');
    send.disabled=qcellEl('qcellSeller').options.length<2;
  } catch(error){status.textContent=error.message;}
  finally {button.disabled=false;}
}
document.addEventListener('DOMContentLoaded',()=>{
  qcellInit();
  qcellEl('qcellApplyCoupon').addEventListener('click',qcellQuote);
  qcellEl('qcellCoupon').addEventListener('input',()=>{qcellEl('qcellSend').disabled=true;});
  qcellEl('qcellCheckoutForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const send=qcellEl('qcellSend'), status=qcellEl('qcellCheckoutStatus');
    send.disabled=true;
    try {
      const data=Object.fromEntries(new FormData(event.target));
      const response=await qcellApi('checkout',{...qcellCheckout,...data});
      const link=qcellEl('qcellOpenWhatsapp');
      link.href=response.url;link.hidden=false;link.focus();
      event.target.hidden=true;
      status.textContent='Pedido registrado. Abra o WhatsApp para enviar a mensagem.';
    } catch(error){status.textContent=error.message;send.disabled=false;}
  });
});
