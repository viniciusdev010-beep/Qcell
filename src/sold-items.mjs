import {reportPeriods} from './dashboard-report.mjs';

const pageSize=12;
function positiveFilter(params,name,fallback) {
  const raw=params.get(name);
  if (raw===null||raw==='') return fallback;
  const value=Number(raw);
  if (!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(value)) {
    throw Object.assign(new Error('Filtro inválido para itens vendidos.'),{status:400});
  }
  return value;
}

export async function soldItemsReport(sql,params,now) {
  const {current,today,asOf}=reportPeriods(params,now);
  const seller=positiveFilter(params,'seller',null);
  const page=positiveFilter(params,'page',1);
  const [result]=await sql`
    WITH sold_orders AS (
      SELECT l.id AS order_id, l.seller, s.name AS seller_name,l.created,l.items
      FROM leads l JOIN sellers s ON s.id=l.seller
      WHERE l.state='vendido'
        AND l.created >= (${current.from}::date::timestamp AT TIME ZONE 'America/Sao_Paulo')
        AND l.created < least((${current.to}::date+1)::timestamp AT TIME ZONE 'America/Sao_Paulo',${asOf}::timestamptz)
        AND (${seller}::bigint IS NULL OR l.seller=${seller}::bigint)
    ), items AS (
      SELECT o.order_id,o.seller_name,o.created,entry.position,
        nullif(entry.value->>'name','') AS name,
        nullif(entry.value->>'color','') AS color,
        nullif(entry.value->>'storage','') AS storage,
        nullif(entry.value->>'condition','') AS condition,
        CASE WHEN entry.value->>'qty' ~ '^[1-9][0-9]{0,8}$' THEN (entry.value->>'qty')::int END AS quantity,
        CASE WHEN entry.value->>'price' ~ '^[0-9]{1,9}$' THEN (entry.value->>'price')::int END AS unit_price
      FROM sold_orders o
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(o.items)='array' THEN o.items ELSE '[]'::jsonb END
      ) WITH ORDINALITY AS entry(value,position)
      WHERE jsonb_typeof(entry.value)='object'
    ), totals AS (
      SELECT count(*)::int AS lines,coalesce(sum(quantity),0) AS units,count(DISTINCT order_id)::int AS orders
      FROM items
    ), page_bounds AS (
      SELECT least(${page}::bigint,greatest(1,ceil(lines::numeric/${pageSize}::int)::int)) AS page
      FROM totals
    ), slice AS (
      SELECT items.* FROM items
      ORDER BY created DESC,order_id,position
      LIMIT ${pageSize}::int OFFSET (SELECT (page-1)*${pageSize}::int FROM page_bounds)
    )
    SELECT totals.*, (SELECT page FROM page_bounds)::int AS page,
      (SELECT count(*)::int FROM sold_orders)-totals.orders AS orders_without_items,
      coalesce((SELECT json_agg(part ORDER BY part.created DESC,part.order_id,part.position) FROM slice part),'[]') AS items,
      coalesce((SELECT json_agg(json_build_object('id',id,'name',name) ORDER BY name,id) FROM sellers),'[]') AS sellers
    FROM totals
  `;
  return {...result,units:Number(result.units),current,today,pageSize};
}
