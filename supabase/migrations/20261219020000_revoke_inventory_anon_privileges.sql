-- 인증되지 않은 역할에 기본 부여된 테이블 권한도 제거한다.
revoke all on table public.inventory_partners, public.inventory_parts, public.inventory_transactions from anon;
