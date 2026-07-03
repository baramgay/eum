-- 046_rpc_defense_in_depth.sql — RPC 함수 내부 이중 방어 + 의도적 정책 부재 문서화
--
-- 044에서 create_derived_table/increment_and_check_quota의 EXECUTE 권한을
-- service_role 전용으로 회수했다. 이 마이그레이션은 향후 누군가 실수로
-- authenticated/anon에 GRANT를 다시 넓히더라도 함수 자체가 거부하도록
-- auth.role() 검사를 함수 본문에도 추가해 방어선을 이중화한다(GRANT 회수가
-- 1차 방어, 함수 내부 가드가 2차 방어).
--
-- 겸사겸사 발견된 버그 수정: 로컬 재현 검증 중 create_derived_table의 두 실행
-- 경로가 모두 실제로는 호출 시 오류를 내는 것을 확인했다(사전에는 실제 Postgres
-- 대상 테스트가 없어 발견되지 못함). p_columns 자동 추론 경로는 PL/pgSQL 변수 k와
-- 쿼리 별칭 k가 충돌(column reference "k" is ambiguous)했고, p_columns 수동 지정
-- 경로는 WITH ORDINALITY 별칭 c(val, ordinality)를 레코드가 아닌 jsonb처럼
-- (c->>'name') 참조해 타입 오류가 났다. 별칭을 kk로 바꾸고 c.val로 수정한다.

CREATE OR REPLACE FUNCTION public.create_derived_table(p_table_name text, p_columns jsonb, p_rows jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  col_defs     TEXT;
  keys         TEXT[];
  rec          JSONB;
  k            TEXT;
  v            JSONB;
  insert_cols  TEXT;
  insert_vals  TEXT;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'create_derived_table은 service_role 전용 함수입니다';
  END IF;

  -- 컬럼 정의 구성. p_columns 가 비어 있으면 첫 행에서 추론한다.
  IF p_columns IS NULL OR jsonb_array_length(p_columns) = 0 THEN
    IF p_rows IS NULL OR jsonb_array_length(p_rows) = 0 THEN
      RAISE EXCEPTION 'p_columns 와 p_rows 둘 다 비어 있습니다';
    END IF;
    SELECT array_agg(kk ORDER BY kk) INTO keys FROM jsonb_object_keys(p_rows->0) AS kk;
    SELECT string_agg(
      format('%I %s', kk, CASE
        WHEN jsonb_typeof(p_rows->0->kk) = 'number' THEN
          CASE WHEN (p_rows->0->>kk)::numeric = (p_rows->0->>kk)::integer
               THEN 'INTEGER' ELSE 'FLOAT' END
        WHEN jsonb_typeof(p_rows->0->kk) = 'boolean' THEN 'BOOLEAN'
        ELSE 'TEXT'
      END),
      ', '
    )
    INTO col_defs
    FROM unnest(keys) AS kk;
  ELSE
    SELECT array_agg(c.val->>'name' ORDER BY c.ordinality) INTO keys
    FROM jsonb_array_elements(p_columns) WITH ORDINALITY AS c(val, ordinality);
    SELECT string_agg(format('%I %s', c->>'name', c->>'type'), ', ')
    INTO col_defs
    FROM jsonb_array_elements(p_columns) AS c;
  END IF;

  -- 동적 테이블 생성
  EXECUTE format('DROP TABLE IF EXISTS %I', p_table_name);
  EXECUTE format('CREATE TABLE %I (%s)', p_table_name, col_defs);

  IF p_rows IS NULL OR jsonb_array_length(p_rows) = 0 THEN
    RETURN;
  END IF;

  -- 행 삽입. 키 순서를 p_columns/keys 기준으로 고정해 컬럼-값 정합성을 유지한다.
  FOR rec IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    insert_cols := array_to_string(ARRAY(SELECT quote_ident(kk) FROM unnest(keys) AS kk), ', ');
    insert_vals := '';
    FOREACH k IN ARRAY keys LOOP
      v := rec->k;
      IF insert_vals <> '' THEN insert_vals := insert_vals || ', '; END IF;
      IF v IS NULL OR jsonb_typeof(v) = 'null' THEN
        insert_vals := insert_vals || 'NULL';
      ELSIF jsonb_typeof(v) = 'number' THEN
        insert_vals := insert_vals || (v#>>'{}');
      ELSIF jsonb_typeof(v) = 'boolean' THEN
        insert_vals := insert_vals || (v#>>'{}');
      ELSE
        insert_vals := insert_vals || quote_literal(v#>>'{}');
      END IF;
    END LOOP;
    EXECUTE format('INSERT INTO %I (%s) VALUES (%s)', p_table_name, insert_cols, insert_vals);
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_and_check_quota(p_user_id uuid, p_daily_limit integer DEFAULT 100, p_monthly_limit integer DEFAULT 2000)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_date DATE := CURRENT_DATE;
  v_month TEXT := to_char(CURRENT_DATE, 'YYYY-MM');
  v_daily_calls INTEGER := 0;
  v_monthly_calls INTEGER := 0;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'increment_and_check_quota는 service_role 전용 함수입니다';
  END IF;

  -- 당일 row 없으면 생성 (idempotent)
  INSERT INTO llm_usage (user_id, date, month, calls, tokens)
  VALUES (p_user_id, v_date, v_month, 0, 0)
  ON CONFLICT (user_id, date) DO NOTHING;

  -- FOR UPDATE로 row 잠금 → 동시 요청 직렬화
  SELECT calls INTO v_daily_calls
  FROM llm_usage
  WHERE user_id = p_user_id AND date = v_date
  FOR UPDATE;

  IF v_daily_calls >= p_daily_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', format('일일 LLM 호출 한도(%s)를 초과했습니다', p_daily_limit)
    );
  END IF;

  -- 월간 집계 (당일 row 잠금 상태에서 읽으므로 안정적)
  SELECT COALESCE(SUM(calls), 0) INTO v_monthly_calls
  FROM llm_usage
  WHERE user_id = p_user_id AND month = v_month;

  IF v_monthly_calls >= p_monthly_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', format('월간 LLM 호출 한도(%s)를 초과했습니다', p_monthly_limit)
    );
  END IF;

  -- 한도 내 → 카운터 증가
  UPDATE llm_usage
  SET calls = calls + 1, updated_at = now()
  WHERE user_id = p_user_id AND date = v_date;

  RETURN jsonb_build_object('allowed', true);
END;
$function$;

-- ─────────────────────────────────────────────────────────────────────────
-- tenants/submissions DELETE — 두 테이블 모두 DELETE 정책이 없어 RLS 기본값(정책
-- 없으면 거부)에 의해 authenticated/anon은 삭제할 수 없고 service_role만 가능하다.
-- 의도된 설계임을 명시적으로 남겨 향후 "왜 DELETE가 안 되지" 하는 혼동을 막는다.
-- ─────────────────────────────────────────────────────────────────────────

COMMENT ON TABLE tenants IS '기관 목록. DELETE RLS 정책 없음(의도됨) — service_role만 삭제 가능. 앱에서는 기관 삭제 대신 status=rejected로 비활성화한다.';
COMMENT ON TABLE submissions IS '데이터 제출. DELETE RLS 정책 없음(의도됨) — service_role만 삭제 가능. 제출 이력은 감사 목적상 앱 레이어에서 삭제를 노출하지 않는다.';
