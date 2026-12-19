import { inspectInventory } from './inspect.mjs';

// The returned SQL contains private backup data; keep it outside the repository.
export function createImportSql(data) {
  const inspection = inspectInventory(data);
  if (inspection.errors.length) throw new Error(`원본 검증 오류 ${inspection.errors.length}건`);
  const payload = Buffer.from(JSON.stringify(data), 'utf8').toString('base64');
  return `begin;
create temporary table inventory_import_source (payload jsonb not null) on commit drop;
insert into inventory_import_source values (convert_from(decode('${payload}', 'base64'), 'UTF8')::jsonb);
do $$
begin
  if exists(select 1 from public.inventory_parts p, inventory_import_source s, jsonb_array_elements(s.payload->'parts') x where p.legacy_id = x->>'id')
    or exists(select 1 from public.inventory_partners p, inventory_import_source s, jsonb_array_elements(s.payload->'partners') x where p.legacy_id = x->>'id')
    or exists(select 1 from public.inventory_transactions t, inventory_import_source s, jsonb_array_elements(s.payload->'txns') x where t.legacy_id = x->>'id')
  then raise exception '이관된 원본 ID가 이미 존재합니다. 데이터 대조가 필요합니다.'; end if;
end $$;
insert into public.inventory_partners (legacy_id, name, legacy_payload)
select x->>'id', x->>'name', x from inventory_import_source s, jsonb_array_elements(s.payload->'partners') x;
insert into public.inventory_parts (legacy_id, model, code, spec, default_partner, legacy_created_at, legacy_payload)
select x->>'id', coalesce(x->>'model',''), coalesce(x->>'code',''), coalesce(x->>'spec',''), coalesce(x->>'defaultPartner',''), nullif(x->>'createdAt','')::bigint, x from inventory_import_source s, jsonb_array_elements(s.payload->'parts') x;
insert into public.inventory_transactions (legacy_id, part_id, type, qty, defect, shortage, surplus, transaction_date, note, partner, lot, adjustment, legacy_created_at, legacy_payload)
select x->>'id', p.id, x->>'type', (x->>'qty')::bigint, coalesce((x->>'defect')::bigint,0), coalesce((x->>'shortage')::bigint,0), coalesce((x->>'surplus')::bigint,0), x->>'date', coalesce(x->>'note',''), coalesce(x->>'partner',''), coalesce(x->>'lot',''), x->>'adj', nullif(x->>'createdAt','')::bigint, x
from inventory_import_source s, jsonb_array_elements(s.payload->'txns') x join public.inventory_parts p on p.legacy_id = x->>'partId';
do $$
begin
  if (select count(*) from public.inventory_transactions t, inventory_import_source s where t.legacy_id in (select x->>'id' from jsonb_array_elements(s.payload->'txns') x)) <> (select jsonb_array_length(payload->'txns') from inventory_import_source) then raise exception '원장 건수 불일치'; end if;
  if exists (
    with expected as (
      select x->>'partId' as legacy_part_id,
        sum(case x->>'type' when 'in' then (x->>'qty')::bigint else -(x->>'qty')::bigint end - coalesce((x->>'defect')::bigint, 0) - coalesce((x->>'shortage')::bigint, 0) + coalesce((x->>'surplus')::bigint, 0)) as stock
      from inventory_import_source s, jsonb_array_elements(s.payload->'txns') x group by x->>'partId'
    ), actual as (
      select p.legacy_id, sum(case t.type when 'in' then t.qty else -t.qty end - t.defect - t.shortage + t.surplus) as stock
      from public.inventory_parts p join public.inventory_transactions t on t.part_id = p.id
      where t.legacy_id in (select x->>'id' from inventory_import_source s, jsonb_array_elements(s.payload->'txns') x)
      group by p.legacy_id
    )
    select 1 from expected e full join actual a on a.legacy_id = e.legacy_part_id where e.stock is distinct from a.stock
  ) then raise exception '부품별 재고 불일치'; end if;
end $$;
commit;`;
}
