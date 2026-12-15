'use strict';

const soldItemDate=new Intl.DateTimeFormat('pt-BR',{
  timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'
});

function soldItemsMarkup(){
  const periods=Object.entries(overviewPeriods).map(([key,label])=>
    `<button type="button" data-sold-period="${key}" aria-pressed="${key==='month'}">${label}</button>`).join('');
  return `<div id="sold-items-report">
    <header class="qcell-sold-heading">
      <div>
        <h1>Itens vendidos</h1>
        <p>Consulte quais aparelhos cada vendedor vendeu e localize o pedido de cada item.</p>
      </div>
      <span class="qcell-sold-owner">${adminIcon('shield-check')} Acesso do proprietário</span>
    </header>
    <section class="qcell-overview-card qcell-report-controls qcell-sold-controls" aria-label="Filtros dos itens vendidos">
      <div class="qcell-report-controls-main">
        <div><h2>Período da consulta</h2><p data-sold-dates></p></div>
        <div class="qcell-period-options" role="group" aria-label="Período dos itens vendidos">${periods}</div>
      </div>
      <form class="qcell-custom-period" hidden>
        <label>Data inicial<input type="date" name="from" required></label>
        <label>Data final<input type="date" name="to" required></label>
        <button class="primary" type="submit">Aplicar período</button>
      </form>
      <label class="qcell-sold-seller" for="sold-seller">Vendedor
        <select id="sold-seller" disabled><option value="">Todos os vendedores</option></select>
      </label>
      <p class="qcell-report-status" role="status" data-sold-status hidden></p>
    </section>
    <div data-sold-content aria-busy="true"></div>
  </div>`;
}

function soldItemRow(item){
  const variation=[item.color,item.storage,item.condition].filter(Boolean).map(e).join(' · ');
  const day=soldItemDate.format(new Date(item.created));
  return `<tr>
    <th scope="row"><strong>${e(item.name||'Modelo sem nome registrado')}</strong><small>${variation||'Variação sem registro'}</small></th>
    <td><span class="qcell-sold-mobile-label">Vendedor</span>${e(item.seller_name)}</td>
    <td><span class="qcell-sold-mobile-label">Quantidade</span>${item.quantity===null?'—':overviewNumbers.format(item.quantity)}</td>
    <td><span class="qcell-sold-mobile-label">Preço unitário</span>${item.unit_price===null?'—':brl(item.unit_price)}</td>
    <td><span class="qcell-sold-mobile-label">Pedido</span>
      <button type="button" data-sold-copy="${e(item.order_id)}" title="Copiar identificação completa do pedido">${adminIcon('copy')} #${e(item.order_id.slice(0,8))}</button>
      <small>${e(day)}</small>
    </td>
  </tr>`;
}

function renderSoldItems(target,report){
  const totalPages=Math.max(1,Math.ceil(report.lines/report.pageSize));
  target.innerHTML=`<dl class="qcell-sold-summary">
    <div class="qcell-overview-metric"><dt>${adminIcon('boxes')} Unidades vendidas</dt><dd class="qcell-metric">${overviewNumbers.format(report.units)}</dd></div>
    <div class="qcell-overview-metric"><dt>${adminIcon('receipt-text')} Pedidos com itens</dt><dd class="qcell-metric">${overviewNumbers.format(report.orders)}</dd></div>
  </dl>
  <section class="qcell-overview-card qcell-sold-results">
    <div class="qcell-sold-results-header">
      <h2 tabindex="-1">Itens no período</h2>
      <span>${overviewNumbers.format(report.lines)} ${report.lines===1?'linha':'linhas'}</span>
    </div>
    ${report.items.length?`<table aria-label="Itens dos pedidos vendidos">
      <thead><tr><th scope="col">Aparelho</th><th scope="col">Vendedor</th><th scope="col">Qtd.</th><th scope="col">Preço unitário</th><th scope="col">Pedido e data de entrada</th></tr></thead>
      <tbody>${report.items.map(soldItemRow).join('')}</tbody>
    </table>`:`<p class="qcell-overview-empty">${adminIcon('package-search')} Nenhum item vendido para os filtros selecionados.</p>`}
    ${totalPages>1?`<nav class="qcell-sold-pages" aria-label="Páginas dos itens vendidos">
      <button type="button" data-sold-page="${report.page-1}" ${report.page===1?'disabled':''}>Anterior</button>
      <span>Página ${report.page} de ${totalPages}</span>
      <button type="button" data-sold-page="${report.page+1}" ${report.page===totalPages?'disabled':''}>Próxima</button>
    </nav>`:''}
    ${report.orders_without_items>0?`<p class="qcell-report-note">${overviewNumbers.format(report.orders_without_items)} ${report.orders_without_items===1?'pedido vendido sem itens registrados ficou':'pedidos vendidos sem itens registrados ficaram'} fora da lista.</p>`:''}
    <p class="qcell-report-note">O período considera a data de entrada do pedido. O preço unitário é o valor registrado no pedido, antes de descontos gerais.</p>
  </section>`;
  window.lucide?.createIcons();
}

function mountSoldItems(root){
  const content=root.querySelector('[data-sold-content]');
  const status=root.querySelector('[data-sold-status]');
  const dates=root.querySelector('[data-sold-dates]');
  const seller=root.querySelector('#sold-seller');
  const form=root.querySelector('form');
  const periodButtons=[...root.querySelectorAll('[data-sold-period]')];
  let applied={period:'month'};
  let version=0;

  function activatePeriod(period){
    for(const button of periodButtons) button.setAttribute('aria-pressed',String(button.dataset.soldPeriod===period));
    form.hidden=period!=='custom';
  }
  function setStatus(message,error=false){
    status.textContent=message;
    status.hidden=!message;
    status.classList.toggle('qcell-report-error',error);
  }
  async function load(filters,page=1,focusList=false){
    const request=++version;
    content.setAttribute('aria-busy','true');
    setStatus('Buscando itens vendidos…');
    const params=new URLSearchParams({...filters,seller:seller.value,page});
    try{
      const report=await call('admin/sold-items?'+params);
      if(!root.isConnected||request!==version) return;
      applied=filters;
      activatePeriod(filters.period);
      form.elements.from.max=report.today;
      form.elements.to.max=report.today;
      form.elements.from.value=report.current.from;
      form.elements.to.value=report.current.to;
      seller.innerHTML='<option value="">Todos os vendedores</option>'+report.sellers.map(person=>
        `<option value="${e(person.id)}">${e(person.name)}</option>`).join('');
      seller.value=params.get('seller');
      seller.disabled=false;
      dates.textContent=overviewRange(report.current);
      renderSoldItems(content,report);
      setStatus('');
      if(focusList) content.querySelector('h2').focus();
    }catch(error){
      if(root.isConnected&&request===version) setStatus(error.message||'Não foi possível carregar os itens vendidos.',true);
    }finally {
      if(root.isConnected&&request===version) content.setAttribute('aria-busy','false');
    }
  }
  root.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if(!button) return;
    if(button.dataset.soldPeriod){
      const period=button.dataset.soldPeriod;
      if(period==='custom'){
        ++version;
        content.setAttribute('aria-busy','false');
        activatePeriod(period);
        setStatus('');
        form.elements.from.focus();
      }else load({period});
      return;
    }
    if(button.dataset.soldPage){load(applied,Number(button.dataset.soldPage),true);return;}
    if(button.dataset.soldCopy){
      try {
        await navigator.clipboard.writeText(button.dataset.soldCopy);
        setStatus('Número do pedido copiado.');
      }catch {
        setStatus('Número do pedido '+button.dataset.soldCopy);
      }
    }
  });
  seller.addEventListener('change',()=>load(applied));
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const {from,to}=Object.fromEntries(new FormData(form));
    if(from>to){setStatus('A data inicial deve ser igual ou anterior à data final.',true);return;}
    load({period:'custom',from,to});
  });
  load(applied);
}
