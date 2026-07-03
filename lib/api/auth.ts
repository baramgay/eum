import { timingSafeEqual } from 'crypto'

/**
 * 타이밍 공격에 안전한 시크릿 비교. CRON_SECRET/QUALITY_SECRET 등
 * `===` 비교로는 문자열 길이·일치 접두사 길이가 응답 시간 차이로 노출될 수 있는
 * 지점에 사용한다. 길이가 다르면 즉시 false(비교 자체는 상수 시간이 아니지만
 * 시크릿 값 노출과 무관해 실질적 위험은 없다).
 */
export function safeCompare(a: string, b: string): boolean {
  if (!a || !b) return false
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * API 라우트 공통 역할 판정 헬퍼
 *
 * 배경: `app_metadata.role`은 'admin' | 'center' | 'agency' | 'viewer' | 'public' 5종이며,
 * 'admin'은 `app/api/admin/users/[id]/role/route.ts`에서 실제로 배정 가능한 역할이다.
 * 그러나 다수의 라우트가 `role !== 'center'`만으로 센터 전용 게이트를 걸어,
 * admin 계정이 자신의 권한 범위 내 기능에서도 403으로 차단되는 문제가 있었다.
 * 이 헬퍼로 판정 기준을 한 곳에 모아 향후 드리프트를 방지한다.
 *
 * role·tenant_id는 app_metadata에 저장한다(2026-07-04, 048_app_metadata_migration).
 * user_metadata는 클라이언트 SDK로 최종사용자가 직접 수정 가능해 권한 판정에 쓸 수 없다.
 */
export function isPrivilegedRole(role: string | null | undefined): boolean {
  return role === 'center' || role === 'admin'
}

interface DatasetAccessUser {
  app_metadata?: { role?: string; tenant_id?: string; [key: string]: unknown } | null
}

type AuthClient = { auth: { getUser: () => Promise<{ data: { user: unknown } }> } }

export type RequireUserResult<U> =
  | { ok: true; user: U }
  | { ok: false; status: 401; error: string }

/**
 * 세션 인증 확인 공통 헬퍼. RLS에만 의존해 라우트 자체엔 인증 확인이 없던
 * 지점(ontology/action, ontology/analytics, tenants GET, overview 등)에 적용한다.
 * 기존 ~90개 라우트의 개별 `auth.getUser()` 인라인 확인은 이번에 전수 교체하지 않았다
 * (에러 메시지·구조가 라우트마다 달라 위험 대비 이득이 낮은 광범위 리팩터로 판단).
 */
export async function requireUser<U = { id: string; app_metadata?: { role?: string; tenant_id?: string } }>(
  supabase: AuthClient,
): Promise<RequireUserResult<U>> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, status: 401, error: '인증이 필요합니다' }
  return { ok: true, user: user as U }
}

interface CatalogRow {
  dataset_id: string
  tenant_id: string | null
  is_open: boolean | null
  table_name: string | null
}

type AnySupabaseClient = { from: (table: string) => any }

export type DatasetAccessResult =
  | { ok: true; catalog: CatalogRow }
  | { ok: false; status: 404 | 403; error: string }

/**
 * 데이터셋이 공개(is_open)이거나, 호출자가 해당 테넌트 소속이거나, center/admin인지 확인한다.
 * catalog는 `USING (true)`로 전체 공개 조회가 가능하므로, 원본 테이블(gold_*, 제출 테이블 등)
 * 접근 전에 반드시 이 검사를 거쳐야 한다.
 */
export async function checkDatasetAccess(
  supabase: AnySupabaseClient,
  user: DatasetAccessUser | null,
  datasetId: string,
): Promise<DatasetAccessResult> {
  const { data: catalog, error } = await supabase
    .from('catalog')
    .select('dataset_id,tenant_id,is_open,table_name')
    .eq('dataset_id', datasetId)
    .maybeSingle() as { data: CatalogRow | null; error: { message: string } | null }

  if (error || !catalog) return { ok: false, status: 404, error: '데이터셋을 찾을 수 없습니다' }

  const role = user?.app_metadata?.role
  const tenantId = user?.app_metadata?.tenant_id
  const visible = catalog.is_open === true || isPrivilegedRole(role) || (!!tenantId && catalog.tenant_id === tenantId)

  if (!visible) return { ok: false, status: 403, error: '접근 권한이 없습니다' }
  return { ok: true, catalog }
}
