import { redirect } from 'next/navigation'

/**
 * 공개 체험 모드 플래그 — 인증 경계는 이 파일과 `proxy.ts` 두 곳에만 둔다.
 *
 * `NEXT_PUBLIC_AUTH_DISABLED=true` 이면 로그인 없이 누구나 열람한다.
 * - 비로그인 방문자는 세션 없는 **게스트**다(DB에서는 `anon` 역할).
 * - proxy: 게스트의 페이지·GET API는 통과, 쓰기 API(POST·PUT·PATCH·DELETE)는 일괄 401.
 * - 페이지: `getPageUser()`가 게스트면 null을 돌려주고, 플래그가 꺼져 있으면 /login으로 보낸다.
 * 로그인을 다시 붙일 때는 플래그만 끄면 원래 동작으로 돌아간다.
 */
export function isAuthDisabled(): boolean {
  return process.env.NEXT_PUBLIC_AUTH_DISABLED === 'true'
}

type PageUser = { email?: string; app_metadata?: { role?: string; tenant_id?: string; [key: string]: unknown } }
type AuthClient = { auth: { getUser: () => Promise<{ data: { user: unknown } }> } }

/** 서버 컴포넌트 페이지 공통 인증 경계. 게스트면 null. */
export async function getPageUser(supabase: AuthClient): Promise<PageUser | null> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user && !isAuthDisabled()) redirect('/login')
  return user as PageUser | null
}
