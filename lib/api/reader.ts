import { createClient, createServiceClient } from '@/lib/supabase/server'
import { isAuthDisabled } from '@/lib/auth-mode'
import { isPrivilegedRole } from '@/lib/api/auth'

type Db = Awaited<ReturnType<typeof createClient>>
type SessionUser = { id: string; email?: string; app_metadata?: { role?: string; tenant_id?: string; [key: string]: unknown } }

export interface Reader {
  db: Db
  user: SessionUser | null
  role?: string
  tenantId?: string
  /** 전 기관 데이터를 볼 수 있는지 (center·admin 또는 공개 모드 게스트) */
  seeAll: boolean
  guest: boolean
}

/**
 * 조회(GET) 라우트 공통 인증 경계.
 * - 로그인 사용자: 세션 클라이언트(RLS) 그대로. center·admin만 seeAll.
 * - 공개 체험 모드 게스트: 서비스 롤로 전체 조회. 쓰기는 proxy가 막고, 노출 컬럼은 라우트의 select가 정한다.
 *   비밀값 컬럼(auth_value, key_hash, 사용자 이메일 등)을 내보내는 라우트에는 쓰지 말 것.
 * - 그 외 비로그인: null → 라우트가 401.
 */
export async function getReader(): Promise<Reader | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const role = user.app_metadata?.role as string | undefined
    const tenantId = user.app_metadata?.tenant_id as string | undefined
    return { db: supabase, user: user as SessionUser, role, tenantId, seeAll: isPrivilegedRole(role), guest: false }
  }
  if (!isAuthDisabled()) return null
  return { db: await createServiceClient(), user: null, seeAll: true, guest: true }
}
