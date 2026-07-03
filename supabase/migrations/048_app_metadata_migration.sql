-- 048_app_metadata_migration.sql — user_metadata 기반 권한 판정을 app_metadata로 전환
--
-- 발견 경위: get_advisors(security) 점검 중 rls_references_user_metadata ERROR 47건 확인.
-- Supabase auth.jwt()의 user_metadata는 클라이언트 SDK(supabase.auth.updateUser)로
-- 최종사용자가 직접 수정 가능한 필드다. 그런데 role·tenant_id를 user_metadata에 저장하고
-- 이를 근거로 RLS 정책 40개 이상이 center/admin 권한 및 테넌트 격리를 판정하고 있었다.
-- 즉 임의 인증 사용자가 자신의 user_metadata.role을 'admin'으로 바꾸면 전체 데이터에
-- 접근 가능하고, tenant_id를 바꾸면 다른 기관 데이터 격리도 우회 가능한 상태였다.
--
-- 수정: role·tenant_id를 app_metadata로 이전한다. app_metadata는 GoTrue admin API
-- (service_role 인증 필요)로만 수정 가능해 클라이언트가 직접 조작할 수 없다.
--
-- 1) 기존 사용자 백필: user_metadata → app_metadata 복사 (한 번만 실행되는 데이터 이관)
UPDATE auth.users
SET raw_app_meta_data =
  COALESCE(raw_app_meta_data, '{}'::jsonb)
  || jsonb_strip_nulls(jsonb_build_object(
       'role', raw_user_meta_data ->> 'role',
       'tenant_id', raw_user_meta_data ->> 'tenant_id'
     ))
WHERE raw_user_meta_data ? 'role' OR raw_user_meta_data ? 'tenant_id';

-- 2) 라이브 RLS 정책 전면 재작성 (user_metadata → app_metadata)

-- analysis_records
DROP POLICY IF EXISTS "arec_select" ON analysis_records;
CREATE POLICY "arec_select" ON analysis_records FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "arec_write" ON analysis_records;
CREATE POLICY "arec_write" ON analysis_records FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- analysis_runs
DROP POLICY IF EXISTS "ar_insert" ON analysis_runs;
CREATE POLICY "ar_insert" ON analysis_runs FOR INSERT WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "ar_select" ON analysis_runs;
CREATE POLICY "ar_select" ON analysis_runs FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- anonymous_data_cases
DROP POLICY IF EXISTS "adc_select" ON anonymous_data_cases;
CREATE POLICY "adc_select" ON anonymous_data_cases FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "adc_write" ON anonymous_data_cases;
CREATE POLICY "adc_write" ON anonymous_data_cases FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- api_access_logs
DROP POLICY IF EXISTS "access_logs_center" ON api_access_logs;
CREATE POLICY "access_logs_center" ON api_access_logs FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

-- api_keys
DROP POLICY IF EXISTS "api_keys_rw" ON api_keys;
CREATE POLICY "api_keys_rw" ON api_keys FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- audit_logs
DROP POLICY IF EXISTS "agency_read_own_audit" ON audit_logs;
CREATE POLICY "agency_read_own_audit" ON audit_logs FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = 'agency'::text)
  AND (actor_id = auth.uid())
);
DROP POLICY IF EXISTS "center_read_all_audit" ON audit_logs;
CREATE POLICY "center_read_all_audit" ON audit_logs FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

-- catalog
DROP POLICY IF EXISTS "catalog_update" ON catalog;
CREATE POLICY "catalog_update" ON catalog FOR UPDATE USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- collection_jobs
DROP POLICY IF EXISTS "cjob_select" ON collection_jobs;
CREATE POLICY "cjob_select" ON collection_jobs FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "cjob_write" ON collection_jobs;
CREATE POLICY "cjob_write" ON collection_jobs FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- collection_logs
DROP POLICY IF EXISTS "clog_select" ON collection_logs;
CREATE POLICY "clog_select" ON collection_logs FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "clog_write" ON collection_logs;
CREATE POLICY "clog_write" ON collection_logs FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- collection_sources
DROP POLICY IF EXISTS "csrc_select" ON collection_sources;
CREATE POLICY "csrc_select" ON collection_sources FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "csrc_write" ON collection_sources;
CREATE POLICY "csrc_write" ON collection_sources FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- consultant_comments
DROP POLICY IF EXISTS "comments_insert" ON consultant_comments;
CREATE POLICY "comments_insert" ON consultant_comments FOR INSERT WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

-- embedding_jobs
DROP POLICY IF EXISTS "center_manage_embedding_jobs" ON embedding_jobs;
CREATE POLICY "center_manage_embedding_jobs" ON embedding_jobs FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

-- evaluation_targets
DROP POLICY IF EXISTS "etgt_select" ON evaluation_targets;
CREATE POLICY "etgt_select" ON evaluation_targets FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "etgt_write" ON evaluation_targets;
CREATE POLICY "etgt_write" ON evaluation_targets FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- llm_calls
DROP POLICY IF EXISTS "center_all_llm_calls" ON llm_calls;
CREATE POLICY "center_all_llm_calls" ON llm_calls FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

-- processing_pipelines
DROP POLICY IF EXISTS "pp_delete" ON processing_pipelines;
CREATE POLICY "pp_delete" ON processing_pipelines FOR DELETE USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "pp_insert" ON processing_pipelines;
CREATE POLICY "pp_insert" ON processing_pipelines FOR INSERT WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "pp_select" ON processing_pipelines;
CREATE POLICY "pp_select" ON processing_pipelines FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "pp_update" ON processing_pipelines;
CREATE POLICY "pp_update" ON processing_pipelines FOR UPDATE USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- processing_runs
DROP POLICY IF EXISTS "pr_insert" ON processing_runs;
CREATE POLICY "pr_insert" ON processing_runs FOR INSERT WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "pr_select" ON processing_runs;
CREATE POLICY "pr_select" ON processing_runs FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "pr_update" ON processing_runs;
CREATE POLICY "pr_update" ON processing_runs FOR UPDATE USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- qualitative_inputs
DROP POLICY IF EXISTS "qinp_select" ON qualitative_inputs;
CREATE POLICY "qinp_select" ON qualitative_inputs FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "qinp_write" ON qualitative_inputs;
CREATE POLICY "qinp_write" ON qualitative_inputs FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);

-- quality_results (EXISTS subquery against catalog)
DROP POLICY IF EXISTS "qres_select" ON quality_results;
CREATE POLICY "qres_select" ON quality_results FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (EXISTS (
    SELECT 1 FROM catalog c
    WHERE c.dataset_id = quality_results.dataset_id
      AND (c.is_open = true OR c.tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
  ))
);
DROP POLICY IF EXISTS "qres_write" ON quality_results;
CREATE POLICY "qres_write" ON quality_results FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (EXISTS (
    SELECT 1 FROM catalog c
    WHERE c.dataset_id = quality_results.dataset_id
      AND c.tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text)
  ))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (EXISTS (
    SELECT 1 FROM catalog c
    WHERE c.dataset_id = quality_results.dataset_id
      AND c.tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text)
  ))
);

-- quality_schedules
DROP POLICY IF EXISTS "quality_schedules_delete" ON quality_schedules;
CREATE POLICY "quality_schedules_delete" ON quality_schedules FOR DELETE USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);
DROP POLICY IF EXISTS "quality_schedules_insert" ON quality_schedules;
CREATE POLICY "quality_schedules_insert" ON quality_schedules FOR INSERT WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);
DROP POLICY IF EXISTS "quality_schedules_update" ON quality_schedules;
CREATE POLICY "quality_schedules_update" ON quality_schedules FOR UPDATE USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

-- rag_feedback
DROP POLICY IF EXISTS "rag_feedback_select_center" ON rag_feedback;
CREATE POLICY "rag_feedback_select_center" ON rag_feedback FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

-- submission_uploads (EXISTS subquery against submissions)
DROP POLICY IF EXISTS "supload_select" ON submission_uploads;
CREATE POLICY "supload_select" ON submission_uploads FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (EXISTS (
    SELECT 1 FROM submissions s
    WHERE s.table_name = submission_uploads.table_name
      AND s.tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text)
  ))
);

-- submissions
DROP POLICY IF EXISTS "submissions_insert" ON submissions;
CREATE POLICY "submissions_insert" ON submissions FOR INSERT WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
DROP POLICY IF EXISTS "submissions_select" ON submissions;
CREATE POLICY "submissions_select" ON submissions FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (
    (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = 'agency'::text)
    AND (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
  )
);
DROP POLICY IF EXISTS "submissions_update" ON submissions;
CREATE POLICY "submissions_update" ON submissions FOR UPDATE USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

-- tenants
DROP POLICY IF EXISTS "tenants_delete" ON tenants;
CREATE POLICY "tenants_delete" ON tenants FOR DELETE USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);
DROP POLICY IF EXISTS "tenants_insert" ON tenants;
CREATE POLICY "tenants_insert" ON tenants FOR INSERT WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);
DROP POLICY IF EXISTS "tenants_update" ON tenants;
CREATE POLICY "tenants_update" ON tenants FOR UPDATE USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

-- usage_log (EXISTS subquery against catalog)
DROP POLICY IF EXISTS "ulog_select" ON usage_log;
CREATE POLICY "ulog_select" ON usage_log FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (EXISTS (
    SELECT 1 FROM catalog c
    WHERE c.dataset_id = usage_log.dataset_id
      AND (c.is_open = true OR c.tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
  ))
);

-- webhook_logs
DROP POLICY IF EXISTS "webhook_logs_center" ON webhook_logs;
CREATE POLICY "webhook_logs_center" ON webhook_logs FOR SELECT USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

-- webhooks
DROP POLICY IF EXISTS "webhooks_rw" ON webhooks;
CREATE POLICY "webhooks_rw" ON webhooks FOR ALL USING (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
) WITH CHECK (
  (((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
  OR (tenant_id = ((auth.jwt() -> 'app_metadata'::text) ->> 'tenant_id'::text))
);
