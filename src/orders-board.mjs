import { reportPeriods } from './dashboard-report.mjs';

const columns=['novo','em atendimento','vendido','perdido'];
const pageSize=6;

function positiveInteger(value,fallback){
  if(value===null||value==='') return fallback;
  const number=Number(value);
  if(!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(number)){
    throw Object.assign(new Error('O filtro de pedidos é inválido.'),{status:400});
  }
  return number;
}

export async function ordersBoard(sql,params,now) {
  const {current,today,asOf}=reportPeriods(params,now);
  const seller=positiveInteger(params.get('seller'),null);
  const search=(params.get('q')||'').trim().replace(/^#\s*/,'').toLowerCase().slice(0,36);
  const pages=columns.map((_,i)=>positiveInteger(params.get('page'+i),1));
  const result=await sql`
    WITH requested(state,page,position) AS (
      VALUES ('novo',${pages[0]}::bigint,0),
             ('em atendimento',${pages[1]}::bigint,1),
             ('vendido',${pages[2]}::bigint,2),
             ('perdido',${pages[3]}::bigint,3)
    ), matching AS (
      SELECT l.id,l.customer,l.city,l.seller,s.name AS seller_name,l.items,l.subtotal,l.discount,l.coupon,l.state,l.created
      FROM leads l JOIN sellers s ON s.id=l.seller
      WHERE l.created >= (${current.from}::date::timestamp AT TIME ZONE 'America/Sao_Paulo')
        AND l.created < least((${current.to}::date+1)::timestamp AT TIME ZONE 'America/Sao_Paulo', ${asOf}::timestamptz)
        AND (${seller}::bigint IS NULL OR l.seller=${seller}::bigint)
        AND (${search}::text='' OR strpos(l.id::text,${search}::text)>0)
    ), ranked AS (
      SELECT matching.*,row_number() OVER(PARTITION BY state ORDER BY created DESC,id) AS sequence
      FROM matching
    ), counted AS (
      SELECT state,count(*)::int AS count FROM matching GROUP BY state
    ), windows AS (
      SELECT r.state,r.position,coalesce(c.count,0) AS count,
        least(r.page,greatest(1,ceil(coalesce(c.count,0)::numeric/${pageSize}::int)))::int AS page
      FROM requested r LEFT JOIN counted c USING(state)
    )
    SELECT w.state,w.count,w.page,
      coalesce((
        SELECT json_agg((to_jsonb(m)-'sequence') ORDER BY m.sequence)
        FROM ranked m WHERE m.state=w.state
          AND m.sequence>(w.page::bigint-1)*${pageSize}::int
          AND m.sequence<=w.page::bigint*${pageSize}::int
      ),'[]') AS orders
    FROM windows w ORDER BY w.position
  `;
  const sellers=await sql`SELECT id,name FROM sellers ORDER BY name,id`;
  return {period:current,today,pageSize,columns:result,sellers};
}
