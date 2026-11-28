-- 제출 목록의 의견 수 조인(consultant_comments(count))은 외래키가 있어야 동작한다.
-- 외래키가 없어 조회가 실패하고 목록이 빈 배열로 내려가던 문제 수정 (2026-11-28, 고아 행 0건 확인)
alter table public.consultant_comments
  add constraint consultant_comments_submission_id_fkey
  foreign key (submission_id) references public.submissions(submission_id) on delete cascade;

create index if not exists consultant_comments_submission_id_idx
  on public.consultant_comments(submission_id);
