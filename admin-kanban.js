'use strict';

const boardColumns=[
  {key:'novo',label:'Novo',tone:'new'},
  {key:'em atendimento',label:'Em atendimento',tone:'pending'},
  {key:'vendido',label:'Vendido',tone:'sold'},
  {key:'perdido',label:'Perdido',tone:'lost'}
];
const boardDate=new Intl.DateTimeFormat('pt-BR',{
  timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'
});
const boardLabel=value=>boardColumns.find(column=>column.key===value)?.label||value;
const boardItems=order=>Array.isArray(order.items)?order.items.filter(item=>item&&typeof item==='object'):[];
const boardId=order=>'#'+order.id.slice(0,8);
const boardValue=order=>brl(Number(order.subtotal)-Number(order.discount));
const boardNextStates=order=>{
  if(order.state==='vendido'||![...adminRoles,'vendedor','suporte'].includes(member.role))return [];
  return states.filter(state=>state!==order.state&&(member.role!=='suporte'||state!=='vendido'));
};

function kanbanMarkup() {
  const periodButtons=Object.entries(overviewPeriods).map(([key,label])=>
    `<button type="button" data-board-period="${key}" aria-pressed="${key==='week'}">${label}</button>`).join('');
  return `<div id="orders-board">
    <header class="qcell-sold-heading qcell-kanban-heading">
      <div><h1>Pedidos pelo WhatsApp</h1>
        <p>Acompanhe o atendimento do primeiro contato até a venda.</p></div>
      <span class="qcell-sold-owner">${adminIcon('columns-3')} Quadro Kanban</span>
    </header>
    <section class="qcell-overview-card qcell-board-filters" aria-label="Filtros do quadro">
      <div class="qcell-report-controls-main">
        <div><h2>Filtrar pedidos</h2><p data-board-dates></p></div>
        <div class="qcell-period-options" role="group" aria-label="Período dos pedidos">${periodButtons}</div>
      </div>
      <form data-board-form>
        <div class="qcell-board-date-fields" hidden>
          <label>Data inicial<input type="date" name="from"></label>
          <label>Data final<input type="date" name="to"></label>
        </div>
        <div class="qcell-board-search-fields">
          <label>Número do pedido<input type="search" name="q" placeholder="Ex. #4ba091fd" maxlength="37"></label>
          <label>Vendedor<select id="board-seller" name="seller" disabled><option value="">Todos os vendedores</option></select></label>
          <button class="primary" type="submit">${adminIcon('search')} Buscar pedidos</button>
        </div>
      </form>
      <p class="qcell-report-status" data-board-status role="status" hidden></p>
    </section>
    <div data-board-results aria-busy="true"></div>
    <dialog class="qcell-dialog qcell-board-dialog" aria-labelledby="kanban-order-title"></dialog>
  </div>`;
}

function orderCard(order) {
  const items=boardItems(order);
  const first=items[0];
  const draggable=boardNextStates(order).length>0;
  const day=boardDate.format(new Date(order.created));
  const details=first?[first.color,first.storage].filter(Boolean).map(e):[];
  const others=items.length-1;
  if(others>0) details.push('+'+others+' '+(others===1?'item':'itens'));
  const appearance=details.join(' · ');
  return `<article class="qcell-board-order" data-board-id="${e(order.id)}" draggable="${draggable}">
    <div class="qcell-board-card-top"><span>${e(boardId(order))}</span><time datetime="${e(order.created)}">${e(day)}</time></div>
    <h3>${e(first?.name||'Pedido sem aparelho registrado')}</h3>
    ${appearance?`<p>${appearance}</p>`:''}
    <div class="qcell-board-card-bottom"><span>${adminIcon('user-round')}${e(order.seller_name)}</span><strong>${boardValue(order)}</strong></div>
    <button type="button" data-board-open="${e(order.id)}" aria-label="Abrir pedido ${e(boardId(order))}">Abrir pedido ${adminIcon('arrow-up-right')}</button>
  </article>`;
}

function renderKanban(target,data,mobileColumn) {
  const total=data.columns.reduce((sum,column)=>sum+column.count,0);
  target.innerHTML=`<div class="qcell-board-summary">
    <h2>Etapas do atendimento</h2><span>${overviewNumbers.format(total)} ${total===1?'pedido':'pedidos'}</span>
  </div>
  <div class="qcell-board-mobile-switch" role="group" aria-label="Colunas do Kanban">
    ${data.columns.map((column,i)=>`<button type="button" data-board-column-button="${i}" aria-pressed="${i===mobileColumn}">${boardColumns[i].label} <span>${column.count}</span></button>`).join('')}
  </div>
  <div class="qcell-board-grid">
    ${data.columns.map((column,i)=>{
      const visual=boardColumns[i];
      const last=Math.max(1,Math.ceil(column.count/data.pageSize));
      return `<section class="qcell-board-column qcell-board-${visual.tone}" data-board-state="${i}" data-board-active="${i===mobileColumn}" aria-labelledby="board-title-${i}">
        <header><h3 id="board-title-${i}" tabindex="-1"><i aria-hidden="true"></i>${visual.label}</h3><span class="qcell-board-count">${column.count}</span></header>
        <div class="qcell-board-cards">
          ${column.orders.length?column.orders.map(orderCard).join(''):`<p class="qcell-board-empty">${adminIcon('inbox')} Nenhum pedido nesta etapa.</p>`}
        </div>
        ${last>1?`<div class="qcell-board-pagination">
          <button type="button" data-board-page="${column.page-1}" data-board-slot="${i}" aria-label="Página anterior de ${visual.label}" ${column.page===1?'disabled':''}>${adminIcon('chevron-left')}</button>
          <span>${column.page} de ${last}</span>
          <button type="button" data-board-page="${column.page+1}" data-board-slot="${i}" aria-label="Próxima página de ${visual.label}" ${column.page===last?'disabled':''}>${adminIcon('chevron-right')}</button>
        </div>`:''}
      </section>`;
    }).join('')}
  </div>`;
  window.lucide?.createIcons();
}

function orderDetails(order,selectedState) {
  const items=boardItems(order);
  const next=boardNextStates(order);
  const title=boardId(order);
  return `<div class="qcell-board-dialog-top">
    <div><span>Pedido</span><h2 id="kanban-order-title">${e(title)}</h2></div>
    <button type="button" data-board-close aria-label="Fechar pedido">${adminIcon('x')}</button>
  </div>
  <dl class="qcell-board-detail-meta">
    <div><dt>Status</dt><dd>${e(boardLabel(order.state))}</dd></div>
    <div><dt>Vendedor</dt><dd>${e(order.seller_name)}</dd></div>
    <div><dt>Cliente</dt><dd>${e(order.customer)} · ${e(order.city)}</dd></div>
    <div><dt>Valor final</dt><dd>${boardValue(order)}</dd></div>
    ${order.coupon?`<div><dt>Cupom</dt><dd>${e(order.coupon)}</dd></div>`:''}
  </dl>
  <h3>Aparelhos</h3>
  ${items.length?`<ul class="qcell-board-detail-items">${items.map(item=>
      `<li><strong>${e(item.qty??'—')} × ${e(item.name||'Aparelho sem nome registrado')}</strong>
        <span>${[item.color,item.storage].filter(Boolean).map(e).join(' · ')}</span></li>`).join('')}</ul>`:
    '<p class="qcell-board-note">Este pedido não tem aparelhos registrados.</p>'}
  <p class="qcell-board-note qcell-order-full-id">Número completo <code>${e(order.id)}</code></p>
  ${next.length?`<form data-board-change>
    <label>Mover pedido para<select name="state" required><option value="">Selecione um status</option>
      ${next.map(state=>`<option value="${e(state)}" ${state===selectedState?'selected':''}">${e(boardLabel(state))}</option>`).join('')}
    </select></label>
    <p class="qcell-board-stock-note" data-board-stock ${selectedState==='vendido'?'':'hidden'}>Ao confirmar a venda, o sistema dará baixa nos aparelhos do pedido.</p>
    <p class="qcell-board-error" data-board-change-error role="alert" hidden></p>
    <button type="submit" class="primary">Confirmar alteração</button>
  </form>`:''}`;
}

function bindKanban(root) {
  const results=root.querySelector('[data-board-results]');
  const dialog=root.querySelector('dialog');
  const form=root.querySelector('[data-board-form]');
  const dates=root.querySelector('[data-board-dates]');
  const seller=form.elements.seller;
  const custom=root.querySelector('.qcell-board-date-fields');
  const status=root.querySelector('[data-board-status]');
  const periodButtons=[...root.querySelectorAll('[data-board-period]')];
  let report,panelOrder,draggedId;
  let sequence=0,mobileColumn=0;
  let applied={period:'week',q:'',seller:''};
  const canSelectOrder=()=>Boolean(report);
  const findOrder=id=>report?.columns.flatMap(column=>column.orders).find(order=>order.id===id);

  function setNotice(message,error=false){
    status.hidden=!message;
    status.classList.toggle('qcell-board-error',error);
    status.textContent=message;
  }
  function setPeriod(period){
    for(const button of periodButtons) button.setAttribute('aria-pressed',String(button.dataset.boardPeriod===period));
    custom.hidden=period!=='custom';
    form.elements.from.required=!custom.hidden;
    form.elements.to.required=!custom.hidden;
  }
  function visibleFilters(period){
    const basic={period,q:form.elements.q.value.trim(),seller:seller.value};
    if(period==='custom') return {...basic,from:form.elements.from.value,to:form.elements.to.value};
    return basic;
  }
  function activateMobileColumn(index){
    mobileColumn=index;
    for(const section of results.querySelectorAll('[data-board-state]')){
      section.dataset.boardActive=String(Number(section.dataset.boardState)===index);
    }
    for(const button of results.querySelectorAll('[data-board-column-button]')){
      button.setAttribute('aria-pressed',String(Number(button.dataset.boardColumnButton)===index));
    }
  }
  async function load(filters,pages=[],focusColumn){
    const request=++sequence;
    results.setAttribute('aria-busy','true');
    setNotice('Buscando pedidos…');
    const params=new URLSearchParams({view:'kanban',...filters});
    pages.forEach((page,i)=>params.set('page'+i,page));
    try{
      const response=await call('admin/orders?'+params);
      if(!root.isConnected||request!==sequence) return false;
      applied=filters;
      report=response;
      setPeriod(filters.period);
      form.elements.from.max=response.today;
      form.elements.to.max=response.today;
      form.elements.from.value=response.period.from;
      form.elements.to.value=response.period.to;
      dates.textContent=overviewRange(response.period);
      seller.innerHTML='<option value="">Todos os vendedores</option>'+response.sellers.map(person=>
        `<option value="${e(person.id)}">${e(person.name)}</option>`).join('');
      seller.disabled=false;
      seller.value=filters.seller;
      renderKanban(results,response,mobileColumn);
      if(focusColumn!==undefined) results.querySelector('#board-title-'+focusColumn)?.focus();
      setNotice('');
      return true;
    }catch(error){
      if(root.isConnected&&request===sequence) setNotice(error.message||'Não foi possível carregar os pedidos.',true);
      return false;
    }finally{
      if(root.isConnected&&request===sequence) results.setAttribute('aria-busy','false');
    }
  }
  function openOrder(id,selectedState){
    const order=findOrder(id);
    if(!order) return;
    panelOrder=order;
    dialog.innerHTML=orderDetails(order,selectedState);
    window.lucide?.createIcons();
    if(!dialog.open) dialog.showModal();
  }
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button) return;
    if(button.dataset.boardPeriod){
      const period=button.dataset.boardPeriod;
      setPeriod(period);
      if(period==='custom'){
        ++sequence;
        results.setAttribute('aria-busy','false');
        setNotice('');
        form.elements.from.focus();
      }else load(visibleFilters(period));
      return;
    }
    if(button.dataset.boardOpen){openOrder(button.dataset.boardOpen);return;}
    if(button.hasAttribute('data-board-close')){dialog.close();return;}
    if(button.dataset.boardColumnButton!==undefined){activateMobileColumn(Number(button.dataset.boardColumnButton));return;}
    if(button.dataset.boardPage&&canSelectOrder()){
      const slot=Number(button.dataset.boardSlot);
      const pages=report.columns.map(column=>column.page);
      pages[slot]=Number(button.dataset.boardPage);
      load(applied,pages,slot);
    }
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const period=root.querySelector('[data-board-period][aria-pressed="true"]').dataset.boardPeriod;
    const filters=visibleFilters(period);
    if(period==='custom'&&filters.from>filters.to){
      setNotice('A data inicial deve ser igual ou anterior à data final.',true);
      return;
    }
    load(filters);
  });
  seller.addEventListener('change',()=>form.requestSubmit());
  dialog.addEventListener('change',event=>{
    if(event.target.name==='state') dialog.querySelector('[data-board-stock]').hidden=event.target.value!=='vendido';
  });
  dialog.addEventListener('submit',async event=>{
    if(!event.target.hasAttribute('data-board-change')||!panelOrder) return;
    event.preventDefault();
    const before=panelOrder;
    const change=event.target;
    const state=change.elements.state.value;
    const error=change.querySelector('[data-board-change-error]');
    const submit=change.querySelector('[type="submit"]');
    if(!boardNextStates(before).includes(state))return;
    error.hidden=true;
    submit.disabled=true;
    change.elements.state.disabled=true;
    try{
      await call('admin/orders/'+encodeURIComponent(before.id),{state});
      if(!root.isConnected)return;
      dialog.close();
      const index=states.indexOf(state);
      activateMobileColumn(index);
      if(await load(applied,[],index)) setNotice(`Pedido ${boardId(before)} movido para ${boardLabel(state)}.`);
    }catch(problem){
      if(!change.isConnected)return;
      error.hidden=false;
      error.textContent=problem.message||'Não foi possível atualizar o pedido.';
    }finally{
      submit.disabled=false;
      change.elements.state.disabled=false;
    }
  });

  const removeDropHighlight=()=>results.querySelector('.qcell-drop-target')?.classList.remove('qcell-drop-target');
  results.addEventListener('dragstart',event=>{
    const card=event.target.closest('[data-board-id][draggable="true"]');
    if(!card)return;
    draggedId=card.dataset.boardId;
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData('text/plain',draggedId);
  });
  results.addEventListener('dragover',event=>{
    if(!draggedId)return;
    const column=event.target.closest('[data-board-state]');
    const order=findOrder(draggedId);
    if(!column||!order||!boardNextStates(order).includes(states[Number(column.dataset.boardState)])){
      removeDropHighlight();return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect='move';
    if(!column.classList.contains('qcell-drop-target')){
      removeDropHighlight();column.classList.add('qcell-drop-target');
    }
  });
  results.addEventListener('dragleave',event=>{
    const column=event.target.closest('.qcell-drop-target');
    if(column&&!column.contains(event.relatedTarget))column.classList.remove('qcell-drop-target');
  });
  results.addEventListener('drop',event=>{
    if(!draggedId)return;
    event.preventDefault();
    const column=event.target.closest('[data-board-state]');
    const order=findOrder(draggedId);
    const state=column&&states[Number(column.dataset.boardState)];
    if(order&&boardNextStates(order).includes(state))openOrder(order.id,state);
    draggedId=undefined;removeDropHighlight();
  });
  results.addEventListener('dragend',()=>{draggedId=undefined;removeDropHighlight();});
  load(applied);
}
