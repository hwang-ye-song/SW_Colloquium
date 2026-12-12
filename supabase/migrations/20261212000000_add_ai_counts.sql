-- AI 심층 점검을 한 경우에만 AI가 찾은 단계별 단서 수를 함께 저장합니다 (코드·파일명·줄 번호는 여전히 저장하지 않음).
-- gachsul 프로젝트에 적용됨 (2026-12-12).
alter table public.check_records
  add column ai_collection_count integer check (ai_collection_count between 0 and 10000),
  add column ai_storage_count integer check (ai_storage_count between 0 and 10000),
  add column ai_transfer_count integer check (ai_transfer_count between 0 and 10000),
  add constraint ai_counts_together check (
    (ai_collection_count is null and ai_storage_count is null and ai_transfer_count is null)
    or (ai_collection_count is not null and ai_storage_count is not null and ai_transfer_count is not null)
  );

comment on table public.check_records is '출시전검 저장 기록: 점검 날짜와 항목별 단서 수(규칙 점검, AI 심층 점검을 했다면 AI 단서 수)만 저장 (코드·파일명·줄 번호 없음)';

grant insert (ai_collection_count, ai_storage_count, ai_transfer_count)
  on table public.check_records to anon, authenticated;
