-- 049: Supabase 보안 어드바이저 WARN 잔여 항목 처리
-- (1) function_search_path_mutable 13건 — 검색경로 고정
-- (2) create_derived_table/increment_and_check_quota — 044에서 PUBLIC만 REVOKE되고
--     anon/authenticated에 대한 개별 GRANT가 남아있던 것을 확인(proacl 직접조회), 명시 REVOKE 추가
-- (3) rls_policy_always_true 3건(quality_checklist_state, rag_feedback, usage_log) 강화
--     submission_uploads.supload_insert는 tenant_id/user 스코프 컬럼이 없고 제출물 생성 전
--     선행 업로드 단계라 FK성 검증이 불가 — authenticated 전용 + 이미 잠긴 SELECT로 방어(현행 유지)

-- (1) search_path 고정 (본문이 전부 public 스키마 객체를 비한정 참조하므로 public,pg_temp로 고정 — 동작 불변)
ALTER FUNCTION public.agg_youth_pop(integer) SET search_path = public, pg_temp;
ALTER FUNCTION public.agg_business(integer) SET search_path = public, pg_temp;
ALTER FUNCTION public.agg_facility(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.score_action_data(integer, text) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_table_columns(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.count_emp_lt_biz() SET search_path = public, pg_temp;
ALTER FUNCTION public.count_lon_out_of_range() SET search_path = public, pg_temp;
ALTER FUNCTION public.count_lat_out_of_range() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_catalog_search_vector() SET search_path = public, pg_temp;
ALTER FUNCTION public.count_duplicate_rows(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.update_reports_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.create_derived_table(text, jsonb, jsonb) SET search_path = public, pg_temp;
ALTER FUNCTION public.update_updated_at_column() SET search_path = public, pg_temp;
ALTER FUNCTION public.increment_and_check_quota(uuid, integer, integer) SET search_path = public, pg_temp;

-- (2) anon/authenticated 잔존 개별 EXECUTE 권한 제거 (service_role 전용으로 완전 고정)
REVOKE ALL ON FUNCTION public.create_derived_table(text, jsonb, jsonb) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.increment_and_check_quota(uuid, integer, integer) FROM anon, authenticated;

-- (3-a) quality_checklist_state: role=public(anon 포함) + ALL + true 였던 것을
--       authenticated 전용 + usage_log와 동일한 데이터셋 접근 스코프로 축소
DROP POLICY IF EXISTS checklist_all ON quality_checklist_state;

CREATE POLICY checklist_select ON quality_checklist_state
  FOR SELECT TO authenticated
  USING (
    ((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center', 'admin'])
    OR EXISTS (
      SELECT 1 FROM catalog c
      WHERE c.dataset_id = quality_checklist_state.dataset_id
        AND (c.is_open = true OR c.tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
    )
  );

CREATE POLICY checklist_insert ON quality_checklist_state
  FOR INSERT TO authenticated
  WITH CHECK (
    ((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center', 'admin'])
    OR EXISTS (
      SELECT 1 FROM catalog c
      WHERE c.dataset_id = quality_checklist_state.dataset_id
        AND (c.is_open = true OR c.tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
    )
  );

CREATE POLICY checklist_update ON quality_checklist_state
  FOR UPDATE TO authenticated
  USING (
    ((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center', 'admin'])
    OR EXISTS (
      SELECT 1 FROM catalog c
      WHERE c.dataset_id = quality_checklist_state.dataset_id
        AND (c.is_open = true OR c.tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
    )
  )
  WITH CHECK (
    ((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center', 'admin'])
    OR EXISTS (
      SELECT 1 FROM catalog c
      WHERE c.dataset_id = quality_checklist_state.dataset_id
        AND (c.is_open = true OR c.tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
    )
  );

-- (3-b) rag_feedback: created_by 컬럼이 있으므로 본인 명의로만 기록 가능하도록 스푸핑 방지
DROP POLICY IF EXISTS rag_feedback_insert_authenticated ON rag_feedback;

CREATE POLICY rag_feedback_insert_authenticated ON rag_feedback
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

-- (3-c) usage_log: SELECT 정책과 동일하게 실제 열람 가능한 dataset_id에 대해서만 로그 기록 허용
DROP POLICY IF EXISTS ulog_insert ON usage_log;

CREATE POLICY ulog_insert ON usage_log
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM catalog c
      WHERE c.dataset_id = usage_log.dataset_id
        AND (c.is_open = true OR c.tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
    )
  );
