-- 출시전검 점검 기록: 점검 날짜와 항목별 단서 수만 저장합니다 (코드·파일명·줄 번호는 저장하지 않음).
-- gachsul 프로젝트에 적용됨 (2026-12-11).
create table public.check_records (
  id bigint generated always as identity primary key,
  checked_on date not null default current_date,
  collection_count integer not null check (collection_count between 0 and 10000),
  storage_count integer not null check (storage_count between 0 and 10000),
  transfer_count integer not null check (transfer_count between 0 and 10000),
  review_count integer not null check (review_count between 0 and 10000),
  total_count integer generated always as (collection_count + storage_count + transfer_count + review_count) stored,
  created_at timestamptz not null default now(),
  constraint checked_on_recent check (checked_on between date '2026-01-01' and date '2100-12-31')
);

comment on table public.check_records is '출시전검 저장 기록: 점검 날짜와 항목별 단서 수만 저장 (코드·파일명·줄 번호 없음)';

alter table public.check_records enable row level security;

-- 브라우저(공개 키)는 기록 추가만 가능: 조회·수정·삭제 권한 없음
revoke all on table public.check_records from anon, authenticated;
grant insert (checked_on, collection_count, storage_count, transfer_count, review_count)
  on table public.check_records to anon, authenticated;

create policy "browser can add check records"
  on public.check_records
  for insert
  to anon, authenticated
  with check (checked_on between current_date - 1 and current_date + 1);
