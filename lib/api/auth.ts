/**
 * API 라우트 공통 역할 판정 헬퍼
 *
 * 배경: `user_metadata.role`은 'admin' | 'center' | 'agency' | 'viewer' | 'public' 5종이며,
 * 'admin'은 `app/api/admin/users/[id]/role/route.ts`에서 실제로 배정 가능한 역할이다.
 * 그러나 다수의 라우트가 `role !== 'center'`만으로 센터 전용 게이트를 걸어,
 * admin 계정이 자신의 권한 범위 내 기능에서도 403으로 차단되는 문제가 있었다.
 * 이 헬퍼로 판정 기준을 한 곳에 모아 향후 드리프트를 방지한다.
 */
export function isPrivilegedRole(role: string | null | undefined): boolean {
  return role === 'center' || role === 'admin'
}

interface DatasetAccessUser {
  user_metadata?: { role?: string; tenant_id?: string } | null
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

  const role = user?.user_metadata?.role
  const tenantId = user?.user_metadata?.tenant_id
  const visible = catalog.is_open === true || isPrivilegedRole(role) || (!!tenantId && catalog.tenant_id === tenantId)

  if (!visible) return { ok: false, status: 403, error: '접근 권한이 없습니다' }
  return { ok: true, catalog }
}
