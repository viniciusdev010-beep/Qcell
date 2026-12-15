'use strict';

const overviewPeriods={today:'Hoje',week:'Últimos 7 dias',month:'Últimos 30 dias',custom:'Personalizado'};
const overviewSeries={visits:'Visitas',orders:'Pedidos',sold:'Vendas'};
const overviewMetrics=[
  ['visits','Visitas','eye'],['clicks','Aberturas de produto','smartphone'],
  ['orders','Pedidos','receipt-text'],['coupons','Cupons usados','ticket-percent'],
  ['conversion','Taxa de pedidos vendidos','trending-up']
];
const overviewNumbers=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
const overviewPercent=new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1});
const chartDayMs=86_400_000;
const chartShortDate=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',timeZone:'UTC'});
const chartFullDate=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
const civilDate=value=>new Date(value+'T00:00:00Z');
const chartDay=(start,index)=>new Date(+civilDate(start)+index*chartDayMs).toISOString().slice(0,10);
function overviewRange(period) {
  const from=chartFullDate.format(civilDate(period.from));
  return period.from===period.to?from:from+' a '+chartFullDate.format(civilDate(period.to));
}

function overviewReportMarkup(){
  const buttons=Object.entries(overviewPeriods).map(([key,label])=>
    `<button type="button" data-period="${key}" aria-pressed="${key==='month'}">${label}</button>`).join('');
  return `<div id="overview-report">
    <section class="qcell-overview-card qcell-report-controls" aria-label="Período do relatório">
      <div class="qcell-report-controls-main">
        <div>
          <h2>Período da análise</h2>
          <p data-date-summary></p>
        </div>
        <div class="qcell-period-options" role="group" aria-label="Selecionar período">${buttons}</div>
      </div>
      <form class="qcell-custom-period" hidden>
        <label>Data inicial<input type="date" name="from" required></label>
        <label>Data final<input type="date" name="to" required></label>
        <button type="submit" class="primary">Aplicar período</button>
      </form>
      <p class="qcell-report-status" role="status" hidden></p>
    </section>
    <div data-report-content aria-busy="true"></div>
  </div>`;
}

function compareMetric(key,current,previous){
  if(current===null||previous===null) return {text:'Sem base para comparar',tone:'neutral'};
  const delta=current-previous;
  if(Math.abs(delta)<1e-9) return {text:'Sem variação',tone:'neutral'};
  const sign=delta>0?'+':'−';
  const tone=delta>0?'up':'down';
  if(key==='conversion') return {text:sign+overviewNumbers.format(Math.abs(delta*100))+' p.p.',tone};
  if(previous===0) return {text:'+'+overviewNumbers.format(current)+' desde zero',tone:'up'};
  return {text:sign+overviewPercent.format(Math.abs(delta/previous)),tone};
}
function metricDisplay(key,value){
  if(value===null) return '—';
  return key==='conversion'?overviewPercent.format(value):overviewNumbers.format(value);
}

function renderOverviewReport(target,report,metric){
  const metrics=overviewMetrics.map(([key,label,icon])=>{
    const current=report.current.totals[key], previous=report.previous.totals[key];
    const change=compareMetric(key,current,previous);
    const arrow=change.tone==='neutral'?'minus':change.tone==='up'?'arrow-up-right':'arrow-down-right';
    return `<div class="qcell-overview-metric" data-tilt>
      <dt>${adminIcon(icon)}<span>${label}</span></dt>
      <dd class="qcell-metric">${metricDisplay(key,current)}</dd>
      <dd class="qcell-metric-comparison"><span class="qcell-delta qcell-delta-${change.tone}">
        ${adminIcon(arrow)}${change.text}</span>
        <span class="qcell-metric-previous">Anterior ${metricDisplay(key,previous)}</span>
      </dd>
    </div>`;
  }).join('');
  const options=Object.entries(overviewSeries).map(([key,label])=>
    `<button type="button" data-series="${key}" aria-pressed="${key===metric}">${label}</button>`).join('');
  const sellerRows=report.sellers.map(seller=>`<li><strong>${e(seller.name)}</strong>
    <span>${overviewNumbers.format(seller.orders)} pedidos · ${overviewNumbers.format(seller.sold)} vendidos</span></li>`).join('');
  target.innerHTML=`<dl class="qcell-overview-metrics">${metrics}</dl>
    <div class="qcell-overview-details qcell-report-details">
      <section class="qcell-overview-card qcell-activity-card">
        <div class="qcell-activity-header">
          <div><h2>Atividade por dia</h2><p>Compare os dois períodos.</p></div>
          <div class="qcell-period-options qcell-series-options" role="group" aria-label="Indicador do gráfico">${options}</div>
        </div>
        <div class="qcell-chart-legend"><span><i></i> Período selecionado</span><span><i></i> Período anterior</span></div>
        <div class="qcell-chart-empty" hidden></div>
        <div data-chart-plot class="qcell-chart-plot" tabindex="0" role="group" aria-label="Gráfico diário. Use as setas para escolher o dia.">
          <canvas aria-hidden="true"></canvas>
        </div>
        <div data-chart-readout class="qcell-chart-readout" aria-live="polite">
          <div><span data-current-day></span><strong data-current-value></strong></div>
          <div><span data-previous-day></span><strong data-previous-value></strong></div>
        </div>
        <p class="qcell-report-note">Vendas são pedidos marcados como vendidos, agrupados pelo dia em que foram recebidos.</p>
      </section>
      <section class="qcell-overview-card qcell-seller-report"><h2>Desempenho por vendedor</h2>
        <p>Pedidos registrados no período selecionado.</p>
        ${sellerRows?'<ul>'+sellerRows+'</ul>':`<p class="qcell-overview-empty">${adminIcon('users-round')} Nenhum pedido no período selecionado.</p>`}
        ${member.role==='dono'?'<button type="button" class="qcell-sold-shortcut" data-tab="sold-items">Ver itens vendidos</button>':''}
      </section>
    </div>`;
  window.lucide?.createIcons({root:target});
  applyMetricTilt(target);
}

function bindOverviewReport(root){
  const form=root.querySelector('form');
  const content=root.querySelector('[data-report-content]');
  const summary=root.querySelector('[data-date-summary]');
  const status=root.querySelector('.qcell-report-status');
  const presetButtons=[...root.querySelectorAll('[data-period]')];
  let sequence=0,metric='visits',chart,report;

  function activatePreset(selected) {
    for(const button of presetButtons) button.setAttribute('aria-pressed',String(button.dataset.period===selected));
    form.hidden=selected!=='custom';
  }
  function setStatus(message,error=false){
    status.hidden=!message;
    status.classList.toggle('qcell-report-error',error);
    status.textContent=message;
  }
  async function loadReport(period,range={}) {
    const request=++sequence;
    activatePreset(period);
    content.setAttribute('aria-busy','true');
    setStatus('Atualizando indicadores…');
    const params=new URLSearchParams({period,...range});
    try {
      const payload=await call('admin/dashboard?'+params);
      if(!root.isConnected||request!==sequence) return;
      report=payload;
      form.elements.from.max=payload.today;
      form.elements.to.max=payload.today;
      if(period!=='custom'){
        form.elements.from.value=payload.current.from;
        form.elements.to.value=payload.current.to;
      }
      app.querySelector('[data-overview-period]').textContent=overviewPeriods[period];
      summary.textContent=overviewRange(payload.current)+' · anterior '+overviewRange(payload.previous)+(payload.partialDay?' · até o mesmo horário':'');
      chart?.dispose();
      renderOverviewReport(content,payload,metric);
      chart=mountOverviewChart(content.querySelector('.qcell-activity-card'),payload,metric);
      setStatus('');
    }catch(error){
      if(root.isConnected&&request===sequence) setStatus(error.message||'Não foi possível carregar o relatório.',true);
    }finally{
      if(root.isConnected&&request===sequence) content.setAttribute('aria-busy','false');
    }
  }
  root.addEventListener('click',event=>{
    const periodButton=event.target.closest('[data-period]');
    if(periodButton){
      const period=periodButton.dataset.period;
      if(period==='custom'){
        ++sequence;
        content.setAttribute('aria-busy','false');
        activatePreset(period);
        setStatus('');
        form.elements.from.focus();
      }else loadReport(period);
      return;
    }
    const seriesButton=event.target.closest('[data-series]');
    if(!seriesButton||!report) return;
    metric=seriesButton.dataset.series;
    for(const button of content.querySelectorAll('[data-series]')){
      button.setAttribute('aria-pressed',String(button.dataset.series===metric));
    }
    chart.select(metric);
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const {from,to}=Object.fromEntries(new FormData(form));
    if(from>to){setStatus('A data inicial deve vir antes da data final.',true);return;}
    loadReport('custom',{from,to});
  });
  const lifecycle=new MutationObserver(()=>{
    if(root.isConnected) return;
    lifecycle.disconnect();
    chart?.dispose();
  });
  lifecycle.observe(app,{childList:true});
  loadReport('month');
}

function mountOverviewChart(card,report,initialMetric) {
  const plot=card.querySelector('[data-chart-plot]');
  const canvas=plot.querySelector('canvas');
  const empty=card.querySelector('.qcell-chart-empty');
  const readout=card.querySelector('[data-chart-readout]');
  const ctx=canvas.getContext('2d');
  const last=report.days-1;
  let metric=initialMetric;
  let active=0;
  let domain={left:44,span:1};
  let pointsCurrent=[],pointsPrevious=[];
  const dayValue=(period,index)=>period.daily[chartDay(period.from,index)]?.[metric]||0;

  function sparsePoints(period){
    const start=+civilDate(period.from);
    const values=new Map([[0,0],[last,0]]);
    for(const [date,data] of Object.entries(period.daily)){
      if(!data[metric])continue;
      const index=(+civilDate(date)-start)/chartDayMs;
      values.set(index,data[metric]);
      for(const neighbor of [index-1,index+1]){
        if(neighbor>=0&&neighbor<=last&&!values.has(neighbor)) values.set(neighbor,0);
      }
    }
    return [...values].sort((a,b)=>a[0]-b[0]);
  }
  function updateReadout(){
    readout.querySelector('[data-current-day]').textContent=chartFullDate.format(civilDate(chartDay(report.current.from,active)));
    readout.querySelector('[data-current-value]').textContent=overviewNumbers.format(dayValue(report.current,active));
    readout.querySelector('[data-previous-day]').textContent='Anterior · '+chartFullDate.format(civilDate(chartDay(report.previous.from,active)));
    readout.querySelector('[data-previous-value]').textContent=overviewNumbers.format(dayValue(report.previous,active));
  }
  function maxScale(value){
    const increment=Math.max(1,10**Math.floor(Math.log10(Math.max(1,value)/4)));
    return Math.max(4,Math.ceil(value/(increment*4))*increment*4);
  }
  function draw(){
    if(!ctx||plot.hidden||!plot.isConnected) return;
    const width=plot.clientWidth,height=plot.clientHeight;
    if(!width||!height)return;
    const pixels=Math.min(2,devicePixelRatio||1);
    canvas.width=Math.round(width*pixels);
    canvas.height=Math.round(height*pixels);
    ctx.setTransform(pixels,0,0,pixels,0,0);
    const padding={left:width<390?35:46,right:14,top:17,bottom:29};
    const chartWidth=Math.max(1,width-padding.left-padding.right);
    const chartHeight=Math.max(1,height-padding.top-padding.bottom);
    domain={left:padding.left,span:chartWidth};
    const maxValue=maxScale([...pointsCurrent,...pointsPrevious].reduce((max,point)=>Math.max(max,point[1]),0));
    const x=index=>last?padding.left+(index/last)*chartWidth:padding.left+chartWidth/2;
    const y=value=>padding.top+(1-value/maxValue)*chartHeight;

    ctx.font='11px Inter, system-ui, sans-serif';
    ctx.fillStyle='#aab9d7';
    ctx.strokeStyle='#8093c22d';
    ctx.lineWidth=1;
    ctx.textAlign='right';
    ctx.textBaseline='middle';
    for(let line=0;line<=4;line++){
      const value=maxValue*line/4;
      ctx.beginPath();ctx.moveTo(padding.left,y(value));ctx.lineTo(width-padding.right,y(value));ctx.stroke();
      ctx.fillText(overviewNumbers.format(value),padding.left-6,y(value));
    }
    const tickCount=Math.min(width<390?4:6,report.days);
    ctx.textAlign='center';
    for(let tick=0;tick<tickCount;tick++){
      const day=tickCount===1?0:Math.round(tick*last/(tickCount-1));
      ctx.fillText(chartShortDate.format(civilDate(chartDay(report.current.from,day))),x(day),height-11);
    }

    function trace(points){
      ctx.beginPath();
      points.forEach(([day,value],index)=>index?ctx.lineTo(x(day),y(value)):ctx.moveTo(x(day),y(value)));
    }
    if(last){
      trace(pointsCurrent);
      ctx.lineTo(x(last),y(0));ctx.lineTo(x(0),y(0));ctx.closePath();
      const area=ctx.createLinearGradient(0,padding.top,0,y(0));
      area.addColorStop(0,'#48c5fc54');area.addColorStop(1,'#48c5fc03');
      ctx.fillStyle=area;ctx.fill();
    }
    ctx.strokeStyle='#ae9cf3';
    ctx.lineWidth=1.65;
    ctx.setLineDash([4,5]);
    trace(pointsPrevious);ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle='#70e5fb';ctx.lineWidth=2.3;ctx.lineJoin='round';
    trace(pointsCurrent);ctx.stroke();

    const tickX=x(active);
    ctx.strokeStyle='#9bb4e276';ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(tickX,padding.top);ctx.lineTo(tickX,y(0));ctx.stroke();
    for(const [period,color,size,singleOffset] of [[report.previous,'#ae9cf3',4,6],[report.current,'#70e5fb',4.5,-6]]){
      ctx.beginPath();ctx.arc(tickX+(last?0:singleOffset),y(dayValue(period,active)),size,0,Math.PI*2);
      ctx.fillStyle=color;ctx.fill();
      ctx.strokeStyle='#101831';ctx.lineWidth=1.5;ctx.stroke();
    }
  }
  function select(next){
    metric=next;
    pointsCurrent=sparsePoints(report.current);
    pointsPrevious=sparsePoints(report.previous);
    const hasCurrent=report.current.totals[metric]>0;
    const hasEarlier=report.previous.totals[metric]>0;
    plot.hidden=!hasCurrent&&!hasEarlier;
    readout.hidden=plot.hidden;
    empty.hidden=hasCurrent&&hasEarlier;
    if(!empty.hidden) empty.textContent=!hasCurrent&&!hasEarlier?'Sem registros desse indicador nos dois períodos.':
      !hasCurrent?'Sem registros no período selecionado. O gráfico mostra a comparação anterior.':
      'Sem registros desse indicador no período anterior.';
    if(!plot.hidden){updateReadout();draw();}
  }
  function focusDay(index){
    const next=Math.min(last,Math.max(0,index));
    if(next===active)return;
    active=next;
    updateReadout();
    draw();
  }
  function pointToDay(event){
    const x=event.clientX-plot.getBoundingClientRect().left-domain.left;
    focusDay(Math.round(last*x/domain.span));
  }
  plot.addEventListener('pointermove',event=>{
    if(event.pointerType==='mouse'||event.pointerType==='pen') pointToDay(event);
  });
  plot.addEventListener('click',pointToDay);
  plot.addEventListener('keydown',event=>{
    const target={ArrowRight:active+1,ArrowLeft:active-1,Home:0,End:last}[event.key];
    if(target===undefined)return;
    event.preventDefault();
    focusDay(target);
  });
  const resize = new ResizeObserver(draw);
  resize.observe(plot);
  select(initialMetric);
  return {select,dispose:()=>resize.disconnect()};
}
