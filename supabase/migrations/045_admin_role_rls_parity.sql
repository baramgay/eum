-- 045_admin_role_rls_parity.sql — 기존 RLS 정책에 admin 역할 추가
--
-- 배경: 044에서 앱 레이어의 center 전용 게이트를 isPrivilegedRole()(center 또는 admin)로
-- 통일했으나, 그보다 먼저 정의된 도메인 테이블 RLS 정책은 여전히 'center'만 검사했다.
-- 그 결과 admin 계정은 앱 레이어 통과 후에도 DB RLS에서 데이터가 보이지 않거나
-- 쓰기가 거부되는 불일치가 남아 있었다. 이 마이그레이션은 각 정책의 원래 조건을
-- 그대로 유지한 채 'center' 단일 비교를 ANY(ARRAY['center','admin'])로만 확장한다.
--
-- 생성 방법: 로컬 PostgreSQL 16에 001~044 전체 마이그레이션을 재현한 뒤
-- pg_policies에서 'center'는 포함하고 'admin'은 포함하지 않는 정책 30개를 추출해
-- 원래 정의(FOR/TO/USING/WITH CHECK)를 그대로 보존하며 조건만 치환했다.

DROP POLICY IF EXISTS "ar_insert" ON analysis_runs;
CREATE POLICY "ar_insert" ON analysis_runs FOR INSERT WITH CHECK (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "ar_select" ON analysis_runs;
CREATE POLICY "ar_select" ON analysis_runs FOR SELECT USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "access_logs_center" ON api_access_logs;
CREATE POLICY "access_logs_center" ON api_access_logs FOR SELECT USING (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "api_keys_rw" ON api_keys;
CREATE POLICY "api_keys_rw" ON api_keys FOR ALL USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
) WITH CHECK (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "center_read_all_audit" ON audit_logs;
CREATE POLICY "center_read_all_audit" ON audit_logs FOR SELECT USING (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "cjob_select" ON collection_jobs;
CREATE POLICY "cjob_select" ON collection_jobs FOR SELECT USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "cjob_write" ON collection_jobs;
CREATE POLICY "cjob_write" ON collection_jobs FOR ALL USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
) WITH CHECK (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "clog_select" ON collection_logs;
CREATE POLICY "clog_select" ON collection_logs FOR SELECT USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "clog_write" ON collection_logs;
CREATE POLICY "clog_write" ON collection_logs FOR ALL USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
) WITH CHECK (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "csrc_select" ON collection_sources;
CREATE POLICY "csrc_select" ON collection_sources FOR SELECT USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "csrc_write" ON collection_sources;
CREATE POLICY "csrc_write" ON collection_sources FOR ALL USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
) WITH CHECK (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "comments_insert" ON consultant_comments;
CREATE POLICY "comments_insert" ON consultant_comments FOR INSERT WITH CHECK (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "center_manage_embedding_jobs" ON embedding_jobs;
CREATE POLICY "center_manage_embedding_jobs" ON embedding_jobs FOR ALL USING (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
) WITH CHECK (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "center_all_llm_calls" ON llm_calls;
CREATE POLICY "center_all_llm_calls" ON llm_calls FOR ALL USING (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
) WITH CHECK (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "pp_delete" ON processing_pipelines;
CREATE POLICY "pp_delete" ON processing_pipelines FOR DELETE USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "pp_insert" ON processing_pipelines;
CREATE POLICY "pp_insert" ON processing_pipelines FOR INSERT WITH CHECK (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "pp_select" ON processing_pipelines;
CREATE POLICY "pp_select" ON processing_pipelines FOR SELECT USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "pp_update" ON processing_pipelines;
CREATE POLICY "pp_update" ON processing_pipelines FOR UPDATE USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "pr_insert" ON processing_runs;
CREATE POLICY "pr_insert" ON processing_runs FOR INSERT WITH CHECK (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "pr_select" ON processing_runs;
CREATE POLICY "pr_select" ON processing_runs FOR SELECT USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "pr_update" ON processing_runs;
CREATE POLICY "pr_update" ON processing_runs FOR UPDATE USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "quality_schedules_delete" ON quality_schedules;
CREATE POLICY "quality_schedules_delete" ON quality_schedules FOR DELETE TO authenticated USING (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "quality_schedules_insert" ON quality_schedules;
CREATE POLICY "quality_schedules_insert" ON quality_schedules FOR INSERT TO authenticated WITH CHECK (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "quality_schedules_update" ON quality_schedules;
CREATE POLICY "quality_schedules_update" ON quality_schedules FOR UPDATE TO authenticated USING (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "rag_feedback_select_center" ON rag_feedback;
CREATE POLICY "rag_feedback_select_center" ON rag_feedback FOR SELECT TO authenticated USING (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "submissions_insert" ON submissions;
CREATE POLICY "submissions_insert" ON submissions FOR INSERT WITH CHECK (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);

DROP POLICY IF EXISTS "submissions_select" ON submissions;
CREATE POLICY "submissions_select" ON submissions FOR SELECT USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = 'agency'::text) AND (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text))))
);

DROP POLICY IF EXISTS "submissions_update" ON submissions;
CREATE POLICY "submissions_update" ON submissions FOR UPDATE USING (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "webhook_logs_center" ON webhook_logs;
CREATE POLICY "webhook_logs_center" ON webhook_logs FOR SELECT USING (
  (((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text]))
);

DROP POLICY IF EXISTS "webhooks_rw" ON webhooks;
CREATE POLICY "webhooks_rw" ON webhooks FOR ALL USING (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
) WITH CHECK (
  ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = ANY (ARRAY['center'::text, 'admin'::text])) OR (tenant_id = ((auth.jwt() -> 'user_metadata'::text) ->> 'tenant_id'::text)))
);
