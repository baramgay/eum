-- 044_security_hardening.sql — 보안 정밀진단 결과 반영
-- 배경: 2026-07-03 전체 API 라우트·RLS·RPC 권한 정밀 진단에서 발견된
--       Critical/High 등급 이슈를 수정한다. (kimi.html "보안 정밀 진단" 절 참조)

-- ─────────────────────────────────────────────────────────────────────────
-- 1) 지금까지 RLS가 전혀 적용되지 않았던 테넌트 소속 테이블에 RLS 적용
--    (evaluation_targets/anonymous_data_cases/analysis_records/qualitative_inputs는
--     015·017 마이그레이션에서 생성된 이후 한 번도 RLS가 걸리지 않았다)
-- ─────────────────────────────────────────────────────────────────────────

ALTER TABLE anonymous_data_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE analysis_records     ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_targets   ENABLE ROW LEVEL SECURITY;
ALTER TABLE qualitative_inputs   ENABLE ROW LEVEL SECURITY;

CREATE POLICY "adc_select" ON anonymous_data_cases FOR SELECT USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
);
CREATE POLICY "adc_write" ON anonymous_data_cases FOR ALL USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
) WITH CHECK (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
);

CREATE POLICY "arec_select" ON analysis_records FOR SELECT USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
);
CREATE POLICY "arec_write" ON analysis_records FOR ALL USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
) WITH CHECK (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
);

CREATE POLICY "etgt_select" ON evaluation_targets FOR SELECT USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
);
CREATE POLICY "etgt_write" ON evaluation_targets FOR ALL USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
) WITH CHECK (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
);

CREATE POLICY "qinp_select" ON qualitative_inputs FOR SELECT USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
);
CREATE POLICY "qinp_write" ON qualitative_inputs FOR ALL USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
) WITH CHECK (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
);

-- ─────────────────────────────────────────────────────────────────────────
-- 2) submission_uploads / quality_results / usage_log — 001_initial.sql에서
--    생성된 이후 한 번도 RLS가 걸리지 않은 3개 테이블. tenant_id 컬럼이 없어
--    submissions/catalog와의 관계를 통해 접근 범위를 판정한다.
-- ─────────────────────────────────────────────────────────────────────────

ALTER TABLE submission_uploads ENABLE ROW LEVEL SECURITY;

-- 업로드 시점에는 아직 자신의 tenant 소속 submission이 커밋되지 않았을 수 있어
-- INSERT는 인증된 사용자에게 허용하고(테이블명은 서버에서 생성한 고유값), 조회만 제한한다.
CREATE POLICY "supload_select" ON submission_uploads FOR SELECT USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR EXISTS (
    SELECT 1 FROM submissions s
    WHERE s.table_name = submission_uploads.table_name
      AND s.tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
  )
);
CREATE POLICY "supload_insert" ON submission_uploads FOR INSERT
  TO authenticated WITH CHECK (true);

ALTER TABLE quality_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "qres_select" ON quality_results FOR SELECT USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR EXISTS (
    SELECT 1 FROM catalog c
    WHERE c.dataset_id = quality_results.dataset_id
      AND (c.is_open = true OR c.tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id'))
  )
);
CREATE POLICY "qres_write" ON quality_results FOR ALL USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR EXISTS (
    SELECT 1 FROM catalog c
    WHERE c.dataset_id = quality_results.dataset_id
      AND c.tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
  )
) WITH CHECK (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR EXISTS (
    SELECT 1 FROM catalog c
    WHERE c.dataset_id = quality_results.dataset_id
      AND c.tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
  )
);

ALTER TABLE usage_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ulog_select" ON usage_log FOR SELECT USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR EXISTS (
    SELECT 1 FROM catalog c
    WHERE c.dataset_id = usage_log.dataset_id
      AND (c.is_open = true OR c.tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id'))
  )
);
-- 사용 로그는 열람 시마다 기록되는 저민감 텔레메트리이므로 기록 자체는 제한하지 않는다.
CREATE POLICY "ulog_insert" ON usage_log FOR INSERT
  TO authenticated WITH CHECK (true);

-- ─────────────────────────────────────────────────────────────────────────
-- 3) gold_youth_population / gold_business / gold_public_facility — 유일하게
--    RLS가 누락된 gold_* 테이블. gold_settlement_index(006)와 동일하게 통일한다.
-- ─────────────────────────────────────────────────────────────────────────

ALTER TABLE gold_youth_population  ENABLE ROW LEVEL SECURITY;
ALTER TABLE gold_business          ENABLE ROW LEVEL SECURITY;
ALTER TABLE gold_public_facility   ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'gold_youth_population' AND policyname = 'gyp_public_read') THEN
    CREATE POLICY "gyp_public_read" ON gold_youth_population FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'gold_business' AND policyname = 'gb_public_read') THEN
    CREATE POLICY "gb_public_read" ON gold_business FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'gold_public_facility' AND policyname = 'gpf_public_read') THEN
    CREATE POLICY "gpf_public_read" ON gold_public_facility FOR SELECT USING (true);
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 4) catalog — PATCH(app/api/catalog/[id]/route.ts)가 그동안 UPDATE 정책 부재로
--    인한 "묵시적 거부"에만 의존해 왔다. 앱 레이어 권한 검사(isPrivilegedRole/
--    tenant 일치)를 실제 RLS 정책으로도 명시해 의도치 않은 정책 추가 시에도
--    교차 테넌트 수정이 계속 차단되도록 한다.
-- ─────────────────────────────────────────────────────────────────────────

CREATE POLICY "catalog_update" ON catalog FOR UPDATE USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
) WITH CHECK (
  (auth.jwt() -> 'user_metadata' ->> 'role') IN ('center', 'admin')
  OR tenant_id = (auth.jwt() -> 'user_metadata' ->> 'tenant_id')
);

-- ─────────────────────────────────────────────────────────────────────────
-- 5) tenants — status/reject_reason/notes(020·021에서 추가된 관리용 컬럼)가
--    "tenants_public_read USING(true)" 정책을 그대로 물려받아 익명 키로도
--    조회 가능했다. 익명(anon) 접근만이라도 즉시 차단한다.
--    (주의: authenticated 사용자 간 교차 기관 노출은 컬럼 권한만으로는 완전히
--    막을 수 없어 뷰 기반 재설계가 필요하다 — kimi.html 후속 조치 항목 참고)
-- ─────────────────────────────────────────────────────────────────────────

REVOKE SELECT ON tenants FROM anon;
GRANT SELECT (tenant_id, name, gov_type, sgg_cd, onboarded) ON tenants TO anon;
GRANT SELECT (tenant_id, name, gov_type, sgg_cd, onboarded, status, reject_reason, notes) ON tenants TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- 6) 위험 RPC 함수 — PUBLIC(anon/authenticated 기본 포함)에게 열려 있던
--    EXECUTE 권한을 회수한다. Supabase는 함수 생성 시 기본적으로 PUBLIC에
--    EXECUTE를 부여하므로, 명시적으로 REVOKE하지 않으면 anon 키만으로도
--    PostgREST(/rest/v1/rpc/...)를 통해 누구나 호출할 수 있었다.
-- ─────────────────────────────────────────────────────────────────────────

-- 6-1) 서버(service_role) 전용 — 임의 테이블 DROP/CREATE, 타인 쿼터 조작 등
--      실질적으로 서비스 전체에 영향을 주는 함수. service_role 외 호출을 전면 차단한다.
REVOKE ALL ON FUNCTION create_derived_table(text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_derived_table(text, jsonb, jsonb) TO service_role;

REVOKE ALL ON FUNCTION increment_and_check_quota(uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION increment_and_check_quota(uuid, integer, integer) TO service_role;

-- run_select_sql(_safe)는 앱 레이어 화이트리스트 검증을 통과한 SQL만 실행하는 것이
-- 전제이므로, 화이트리스트를 우회하는 직접 RPC 호출을 막기 위해 service_role 전용으로 제한한다.
DO $$ BEGIN
  IF to_regprocedure('run_select_sql(text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION run_select_sql(text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION run_select_sql(text) TO service_role;
  END IF;
  IF to_regprocedure('run_select_sql_safe(text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION run_select_sql_safe(text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION run_select_sql_safe(text) TO service_role;
  END IF;
END $$;

-- 6-2) 서버 코드에서 RLS 클라이언트 또는 service_role 클라이언트 양쪽으로 호출되는
--      조회 전용 집계 함수. anon(비인증) 직접 호출만 차단하고 authenticated·
--      service_role에는 계속 허용한다.
-- 주의: REVOKE ... FROM PUBLIC은 PUBLIC 멤버십으로 상속받던 권한도 함께 제거하므로,
-- service_role도 명시적으로 다시 GRANT하지 않으면 서버 측 호출까지 차단된다.
REVOKE ALL ON FUNCTION agg_youth_pop(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agg_youth_pop(int) TO authenticated, service_role;

REVOKE ALL ON FUNCTION agg_business(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agg_business(int) TO authenticated, service_role;

REVOKE ALL ON FUNCTION agg_facility(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agg_facility(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION score_action_data(int, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION score_action_data(int, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION get_table_columns(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_table_columns(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION count_emp_lt_biz() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION count_emp_lt_biz() TO authenticated, service_role;

REVOKE ALL ON FUNCTION count_lon_out_of_range() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION count_lon_out_of_range() TO authenticated, service_role;

REVOKE ALL ON FUNCTION count_lat_out_of_range() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION count_lat_out_of_range() TO authenticated, service_role;

REVOKE ALL ON FUNCTION count_duplicate_rows(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION count_duplicate_rows(text) TO authenticated, service_role;

-- match_catalog는 pgvector 확장이 있을 때만 생성되므로 존재 여부를 확인한다.
DO $$ BEGIN
  IF to_regprocedure('match_catalog(vector, float, int)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION match_catalog(vector, float, int) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION match_catalog(vector, float, int) TO authenticated, service_role;
  END IF;
END $$;
