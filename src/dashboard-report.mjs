const timeZone = 'America/Sao_Paulo';
const calendarDate = new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
const dayMs = 86_400_000;
const presets = {today:1, week:7, month:30};

function dayNumber(iso) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso ?? '')) return NaN;
  const date=new Date(iso+'T00:00:00Z');
  if(Number.isNaN(+date)||date.toISOString().slice(0,10)!==iso) return NaN;
  return +date/dayMs;
}
const isoDay = day => new Date(day*dayMs).toISOString().slice(0,10);
const badPeriod = message => {throw Object.assign(new Error(message),{status:400});};

export function reportPeriods(params,now=new Date()){
  const period=params.get('period')||'month';
  const parts=Object.fromEntries(calendarDate.formatToParts(now).map(part=>[part.type,part.value]));
  const today=parts.year+'-'+parts.month+'-'+parts.day;
  const todayNumber=dayNumber(today);
  let first,last;
  if(period==='custom'){
    first=dayNumber(params.get('from'));
    last=dayNumber(params.get('to'));
  }else{
    if(!Object.hasOwn(presets,period)) badPeriod('Selecione um período válido.');
    last=todayNumber;
    first=last-presets[period]+1;
  }
  if(!Number.isFinite(first)||!Number.isFinite(last)||first>last||last>todayNumber){
    badPeriod('Informe datas válidas, com o início antes do fim e sem datas futuras.');
  }
  const days=last-first+1;
  if(first-days<dayNumber('0001-01-01')) badPeriod('O intervalo é antigo demais para calcular a comparação.');
  return {
    today,
    days,
    current:{from:isoDay(first),to:isoDay(last)},
    previous:{from:isoDay(first-days),to:isoDay(first-1)},
    asOf:now.toISOString(),
    partialDay:last===todayNumber
  };
}

function summarize(label,period,records){
  const totals={visits:0,clicks:0,orders:0,sold:0,coupons:0};
  const daily={};
  const dayRow=day=>daily[day]??={visits:0,orders:0,sold:0};
  for(const row of records.events){
    if(row.which!==label) continue;
    const visits=Number(row.visits),clicks=Number(row.clicks);
    totals.visits+=visits;
    totals.clicks+=clicks;
    dayRow(row.day).visits=visits;
  }
  for(const row of records.orders){
    if(row.which!==label) continue;
    const orders=Number(row.orders),sold=Number(row.sold),coupons=Number(row.coupons);
    totals.orders+=orders;
    totals.sold+=sold;
    totals.coupons+=coupons;
    Object.assign(dayRow(row.day),{orders,sold});
  }
  return {
    ...period,
    totals:{...totals,conversion:totals.orders?totals.sold/totals.orders:null},
    daily
  };
}

export async function dashboardReport(sql,params,now){
  const periods=reportPeriods(params,now);
  const {current,previous,days,asOf,today,partialDay}=periods;
  const [result]=await sql`
    WITH input(which, first_day, last_day, shift_days) AS (
      VALUES ('current', ${current.from}::date, ${current.to}::date, 0),
             ('previous', ${previous.from}::date, ${previous.to}::date, ${days}::int)
    ), bounds AS (
      SELECT which,
        first_day::timestamp AT TIME ZONE 'America/Sao_Paulo' AS starts_at,
        least((last_day+1)::timestamp,
              (${asOf}::timestamptz AT TIME ZONE 'America/Sao_Paulo')-shift_days*interval '1 day')
          AT TIME ZONE 'America/Sao_Paulo' AS ends_at
      FROM input
    ), event_days AS (
      SELECT b.which, (ev.created AT TIME ZONE 'America/Sao_Paulo')::date::text AS day,
        count(*) FILTER(WHERE ev.kind='visita')::int AS visits,
        count(*) FILTER(WHERE ev.kind='produto')::int AS clicks
      FROM bounds b JOIN events ev ON ev.created>=b.starts_at AND ev.created<b.ends_at
      GROUP BY 1,2
    ), orders_in_period AS (
      SELECT b.which,l.created,l.state,l.coupon,l.seller
      FROM bounds b JOIN leads l ON l.created>=b.starts_at AND l.created<b.ends_at
    ), order_days AS (
      SELECT which, (created AT TIME ZONE 'America/Sao_Paulo')::date::text AS day,
        count(*)::int AS orders,count(*) FILTER(WHERE state='vendido')::int AS sold,
        count(*) FILTER(WHERE coupon IS NOT NULL)::int AS coupons
      FROM orders_in_period GROUP BY 1,2
    ), seller_totals AS (
      SELECT s.name, count(*)::int AS orders,count(*) FILTER(WHERE l.state='vendido')::int AS sold
      FROM orders_in_period l JOIN sellers s ON s.id=l.seller
      WHERE l.which='current' GROUP BY s.id,s.name ORDER BY orders DESC,s.name
    )
    SELECT coalesce((SELECT json_agg(x) FROM event_days x),'[]') AS events,
           coalesce((SELECT json_agg(x) FROM order_days x),'[]') AS orders,
           coalesce((SELECT json_agg(x) FROM seller_totals x),'[]') AS sellers
  `;
  return {
    today,days,partialDay,
    current:summarize('current',current,result),
    previous:summarize('previous',previous,result),
    sellers:result.sellers
  };
}
