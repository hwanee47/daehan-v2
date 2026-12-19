-- 재고관리는 기존 품목 마스터와 독립적이며, 원본 식별자는 재이관 대조에 사용한다.
create table public.inventory_partners (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  name text not null check (btrim(name) <> ''),
  legacy_payload jsonb,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.inventory_parts (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  model text not null default '',
  code text not null default '',
  spec text not null default '',
  default_partner text not null default '',
  legacy_payload jsonb,
  legacy_created_at bigint,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  part_id uuid not null references public.inventory_parts(id) on delete restrict,
  type text not null check (type in ('in', 'out')),
  qty bigint not null check (qty >= 0),
  defect bigint not null default 0 check (defect >= 0),
  shortage bigint not null default 0 check (shortage >= 0),
  surplus bigint not null default 0 check (surplus >= 0),
  transaction_date date not null,
  note text not null default '',
  partner text not null default '',
  lot text not null default '',
  adjustment text check (adjustment in ('', 'adjust', 'flip')),
  legacy_created_at bigint,
  legacy_payload jsonb,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create index inventory_transactions_part_date_idx on public.inventory_transactions (part_id, transaction_date, legacy_created_at, id);
create index inventory_transactions_date_idx on public.inventory_transactions (transaction_date);

create trigger inventory_partners_audit before insert or update on public.inventory_partners for each row execute function public.set_audit_fields();
create trigger inventory_parts_audit before insert or update on public.inventory_parts for each row execute function public.set_audit_fields();
create trigger inventory_transactions_audit before insert or update on public.inventory_transactions for each row execute function public.set_audit_fields();

alter table public.inventory_partners enable row level security;
alter table public.inventory_parts enable row level security;
alter table public.inventory_transactions enable row level security;

create policy inventory_partners_authenticated on public.inventory_partners for all to authenticated using (true) with check (true);
create policy inventory_parts_authenticated on public.inventory_parts for all to authenticated using (true) with check (true);
create policy inventory_transactions_authenticated on public.inventory_transactions for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.inventory_partners, public.inventory_parts, public.inventory_transactions to authenticated;
