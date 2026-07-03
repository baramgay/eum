-- 047_tenants_write_policies.sql — tenants 테이블 INSERT/UPDATE/DELETE 정책 부재로
-- 인한 기관 관리 기능 무동작 버그 수정
--
-- 발견 경위: "tenants 컬럼 재설계"(reject_reason/notes 교차 기관 노출) 후속 조치를
-- 제대로 검증하던 중, tenants 테이블이 001_initial.sql 이후 지금까지 SELECT
-- 정책(tenants_public_read) 하나만 갖고 있었다는 것을 pg_policies로 재확인했다.
-- app/api/tenants/route.ts(POST)·app/api/tenants/[id]/route.ts(PATCH/DELETE)는
-- 모두 RLS가 적용되는 authenticated 연결(createClient())을 사용하는데, INSERT/UPDATE/
-- DELETE 정책이 전혀 없으면 RLS는 기본적으로 이 세 명령을 전부 거부한다.
--
-- 로컬 재현 검증 결과:
--   - INSERT(신규 기관 등록) → "new row violates row-level security policy" 예외로 항상 실패
--   - UPDATE(승인/반려/메모 저장) → 예외는 없지만 0 rows 영향(에러 없이 조용히 아무 일도 안 일어남)
--   - DELETE(기관 삭제) → 마찬가지로 조용히 0 rows
-- 즉 관리자 페이지의 기관 등록·승인·반려·삭제 기능이 전부 무동작이었을 가능성이 높다.
-- (UPDATE/DELETE는 에러가 없어 프론트엔드가 성공으로 오인했을 것이다.)
--
-- 수정: 앱 레이어가 이미 강제하고 있는 조건(POST/PATCH/DELETE 전부 center/admin 전용)과
-- 동일한 조건으로 INSERT/UPDATE/DELETE 정책을 추가해 DB 단에서도 실제로 동작하게 한다.

CREATE POLICY "tenants_insert" ON tenants FOR INSERT WITH CHECK (
  (auth.jwt() -> 'user_metadata' ->> 'role') = ANY (ARRAY['center'::text, 'admin'::text])
);

CREATE POLICY "tenants_update" ON tenants FOR UPDATE USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') = ANY (ARRAY['center'::text, 'admin'::text])
) WITH CHECK (
  (auth.jwt() -> 'user_metadata' ->> 'role') = ANY (ARRAY['center'::text, 'admin'::text])
);

CREATE POLICY "tenants_delete" ON tenants FOR DELETE USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') = ANY (ARRAY['center'::text, 'admin'::text])
);
