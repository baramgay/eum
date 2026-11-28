-- 050: 공개 체험 게스트 AI 일일 총량 카운터 (LLM 비용 상한)
-- 게스트는 계정이 없어 개인 쿼터(llm_usage, user_id UUID)를 쓸 수 없다.
-- 모든 게스트 호출을 날짜별 한 행에 원자적으로 누적하고, 한도를 넘으면 거절한다.
-- 테이블은 정책 없이 RLS만 켜 anon/authenticated 접근을 막고, 함수는 service_role 전용.

CREATE TABLE IF NOT EXISTS public.guest_ai_usage (
  date       DATE PRIMARY KEY DEFAULT CURRENT_DATE,
  calls      INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.guest_ai_usage ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.increment_guest_ai_quota(p_daily_limit INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_calls INTEGER;
BEGIN
  IF p_daily_limit IS NULL OR p_daily_limit <= 0 THEN
    RETURN jsonb_build_object('allowed', false, 'reason', '공개 체험 AI가 꺼져 있습니다');
  END IF;

  INSERT INTO guest_ai_usage (date, calls) VALUES (CURRENT_DATE, 1)
  ON CONFLICT (date) DO UPDATE
    SET calls = guest_ai_usage.calls + 1, updated_at = now()
    WHERE guest_ai_usage.calls < p_daily_limit
  RETURNING calls INTO v_calls;

  IF v_calls IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', '오늘 공개 체험 AI 사용량이 모두 소진되었습니다. 내일 다시 이용해 주세요');
  END IF;

  RETURN jsonb_build_object('allowed', true, 'calls', v_calls);
END;
$$;

REVOKE ALL ON FUNCTION public.increment_guest_ai_quota(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_guest_ai_quota(INTEGER) TO service_role;
