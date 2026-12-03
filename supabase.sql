-- 세이프체크 Supabase 설정
-- Supabase 대시보드 → SQL Editor 에 전체를 붙여넣고 Run 하세요. (여러 번 실행해도 안전합니다)

-- 1) 신고 테이블 ---------------------------------------------------------------
create table if not exists public.reports (
  id             uuid primary key,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  facility       text check (char_length(facility) <= 40),
  address        text check (char_length(address) <= 300),
  lat            double precision check (lat between -90 and 90),
  lng            double precision check (lng between -180 and 180),
  loc_source     text,
  checked        int[]  not null default '{}',
  labels         text[] not null default '{}',
  score          int    not null default 0 check (score between 0 and 100),
  memo           text check (char_length(memo) <= 2000),
  photo_paths    text[] not null default '{}' check (cardinality(photo_paths) <= 3),
  photo_count    int    not null default 0 check (photo_count between 0 and 3),
  status         text   not null default '접수' check (status in ('접수','검토중','조치요청','완료','반려')),
  status_history jsonb  not null default '[]'::jsonb,
  admin_note     text
);
create index if not exists reports_created_at_idx on public.reports (created_at desc);

-- 사용자 앱(AI 점검) 확장 필드 — 예전 버전으로 만든 테이블에도 추가됩니다
alter table public.reports add column if not exists detail     text check (char_length(detail) <= 300);
alter table public.reports add column if not exists group_name text check (char_length(group_name) <= 20);
alter table public.reports add column if not exists dept       text check (char_length(dept) <= 60);
alter table public.reports add column if not exists summary    text check (char_length(summary) <= 2000);
alter table public.reports add column if not exists items      jsonb not null default '[]'::jsonb;
alter table public.reports add column if not exists qa         jsonb not null default '[]'::jsonb;
alter table public.reports add column if not exists ai_used    text check (char_length(ai_used) <= 40);
alter table public.reports add column if not exists draft      text check (char_length(draft) <= 8000);
alter table public.reports drop constraint if exists reports_loc_source_check;
alter table public.reports add constraint reports_loc_source_check check (loc_source in ('gps','map','admin','address','ip'));

-- 2) 관리자 목록 -----------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
grant execute on function public.is_admin() to anon, authenticated;

-- 3) 보안 규칙 (RLS) ----------------------------------------------------------------
alter table public.reports enable row level security;
alter table public.admins  enable row level security;

drop policy if exists "시민 신고 접수" on public.reports;
create policy "시민 신고 접수" on public.reports
  for insert to anon, authenticated
  with check (status = '접수' and admin_note is null and status_history = '[]'::jsonb);

drop policy if exists "관리자 조회" on public.reports;
create policy "관리자 조회" on public.reports for select to authenticated using (public.is_admin());

drop policy if exists "관리자 수정" on public.reports;
create policy "관리자 수정" on public.reports for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "관리자 삭제" on public.reports;
create policy "관리자 삭제" on public.reports for delete to authenticated using (public.is_admin());

drop policy if exists "본인 관리자 여부 확인" on public.admins;
create policy "본인 관리자 여부 확인" on public.admins for select to authenticated using (user_id = auth.uid());

-- 4) 시민용 '내 신고 현황' 조회 (자기 신고 id를 아는 경우 상태만 반환) ------------------
create or replace function public.report_status(ids uuid[])
returns table (id uuid, status text, created_at timestamptz, facility text, score int)
language sql stable security definer set search_path = public as $$
  select r.id, r.status, r.created_at, r.facility, r.score
  from public.reports r
  where r.id = any (ids[1:50])
  order by r.created_at desc;
$$;
grant execute on function public.report_status(uuid[]) to anon, authenticated;

-- 5) 사진 저장소 ------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-photos', 'report-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "시민 사진 업로드" on storage.objects;
create policy "시민 사진 업로드" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'report-photos');

drop policy if exists "관리자 사진 조회" on storage.objects;
create policy "관리자 사진 조회" on storage.objects
  for select to authenticated using (bucket_id = 'report-photos' and public.is_admin());

drop policy if exists "관리자 사진 삭제" on storage.objects;
create policy "관리자 사진 삭제" on storage.objects
  for delete to authenticated using (bucket_id = 'report-photos' and public.is_admin());

-- 6) 실시간 알림 (관리자 화면 자동 갱신) ------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.reports;
exception when duplicate_object then null; end $$;

-- 7) 관리자 등록 --------------------------------------------------------------------
-- Authentication → Users → Add user 로 관리자 계정을 만든 뒤, 아래 이메일을 바꿔 실행하세요.
-- insert into public.admins (user_id)
--   select id from auth.users where email = 'admin@example.com'
-- on conflict do nothing;
