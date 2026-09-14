/**
 * 공개 체험 모드 플래그.
 *
 * `NEXT_PUBLIC_AUTH_DISABLED=true` 이면 로그인 없이 사이트를 열람할 수 있다.
 * - proxy: 미인증 페이지 접근을 /login으로 보내지 않는다 (API 401·관리자 역할 검사는 유지)
 * - Server Component 페이지: `user`가 없어도 리다이렉트하지 않고 게스트로 렌더링
 * - 클라이언트 부트스트랩이 Supabase 익명 세션을 발급받아 이후 API 호출이 기존
 *   인증·RLS 규칙 그대로 통과한다 (별도 Supabase 설정: Authentication → Anonymous sign-ins 허용 필요)
 *
 * NEXT_PUBLIC_ 접두라 클라이언트 번들에 인라인된다. 서버·엣지에서도 동일 값으로 읽힌다.
 */
export function isAuthDisabled(): boolean {
  return process.env.NEXT_PUBLIC_AUTH_DISABLED === 'true'
}

/** 서버 컴포넌트에서만 사용: 빌드 시점이 아닌 요청 시점 값을 읽는다. */
export const AUTH_DISABLED_SERVER_FLAG = 'NEXT_PUBLIC_AUTH_DISABLED'
