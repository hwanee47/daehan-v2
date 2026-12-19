-- 원본에 존재하는 달력상 유효하지 않은 날짜도 값 그대로 보존한다.
alter table public.inventory_transactions
  alter column transaction_date type text using transaction_date::text;
alter table public.inventory_transactions
  add constraint inventory_transactions_date_format check (transaction_date ~ '^\d{4}-\d{2}-\d{2}$');
