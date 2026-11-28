import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getReader } from '@/lib/api/reader'
import { randomHex } from '@/lib/utils'
import { isPrivilegedRole } from '@/lib/api/auth'

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다' }, { status: 401 })

  const body = await req.json() as {
    title?: string
    description?: string
    source?: string
    pipeline_id?: string
    dataset_id?: string
    table_name?: string
    row_count?: number
  }

  if (!body.title) {
    return NextResponse.json({ error: 'title이 필요합니다' }, { status: 400 })
  }

  // 포털 등록은 가공 파이프라인을 쓸 수 있는 역할(center·admin·agency)만 허용
  const role = user.app_metadata?.role as string | undefined
  if (!isPrivilegedRole(role) && role !== 'agency') {
    return NextResponse.json({ error: '포털 등록 권한이 없습니다' }, { status: 403 })
  }

  const tenantId = user.app_metadata?.tenant_id as string
  const datasetId = body.dataset_id ?? ('cat_' + randomHex(4))
  const service = await createServiceClient()

  // 서비스 롤 upsert이므로 기존 행 소유권을 직접 확인한다 (다른 기관 데이터셋 덮어쓰기 차단)
  const { data: existing } = body.dataset_id
    ? await service.from('catalog').select('tenant_id').eq('dataset_id', datasetId).maybeSingle()
    : { data: null }
  if (existing && !isPrivilegedRole(role) && existing.tenant_id !== tenantId) {
    return NextResponse.json({ error: '다른 기관의 데이터셋은 덮어쓸 수 없습니다' }, { status: 403 })
  }

  const { error } = await service.from('catalog').upsert({
    dataset_id:   datasetId,
    tenant_id:    existing?.tenant_id ?? tenantId,
    title:        body.title,
    description:  body.description ?? null,
    table_name:   body.table_name ?? null,
    rows:         body.row_count ?? 0,
    is_open:      false,
    ai_ready:     false,
    high_value:   false,
    updated_at:   new Date().toISOString(),
    derived_from: body.source ? { source: body.source, pipeline_id: body.pipeline_id ?? null } : null,
  }, { onConflict: 'dataset_id' })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ dataset_id: datasetId })
}

export async function GET(req: NextRequest) {
  const reader = await getReader()
  if (!reader) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { db: supabase, user } = reader

  const q        = req.nextUrl.searchParams.get('q') ?? ''
  const theme    = req.nextUrl.searchParams.get('theme') ?? ''
  const isOpen   = req.nextUrl.searchParams.get('open')
  const aiReady        = req.nextUrl.searchParams.get('ai_ready')
  const onlySynthetic  = req.nextUrl.searchParams.get('only_synthetic')
  const tenantId = req.nextUrl.searchParams.get('tenant_id') ?? ''
  const page     = parseInt(req.nextUrl.searchParams.get('page') ?? '1', 10)
  const pageSize = 20

  let query = supabase
    .from('catalog')
    .select('dataset_id,tenant_id,title,description,theme,keywords,layer,table_name,rows,is_open,ai_ready,high_value,updated_at,license,format,api_enabled,derived_from,lineage_ids,suggestions,quality_contract', { count: 'exact' })
    .order('updated_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1)

  if (q.trim()) {
    query = query.textSearch('search_vector', q.trim(), {
      type: 'websearch',
      config: 'simple',
    }) as typeof query
  }
  if (theme)              query = query.eq('theme', theme) as typeof query
  if (isOpen === 'true')  query = query.eq('is_open', true) as typeof query
  if (aiReady === 'true')       query = query.eq('ai_ready', true) as typeof query
  // NOTE: is_pseudonymized/is_synthetic 컬럼이 DB에 없으므로 필터 제외
  if (tenantId)                 query = query.eq('tenant_id', tenantId) as typeof query

  const { data, count, error } = await query

  if (error) {
    // search_vector 컬럼이 아직 없는 경우 ilike 폴백
    const term = `%${q}%`
    const { data: fallback } = await supabase
      .from('catalog')
      .select('dataset_id,tenant_id,title,description,theme,keywords,layer,table_name,rows,is_open,ai_ready,high_value,updated_at,license,format,api_enabled,derived_from,lineage_ids,suggestions,quality_contract')
      .or(`title.ilike.${term},description.ilike.${term}`)
      .order('updated_at', { ascending: false })
      .limit(pageSize)
    return NextResponse.json({
      items: fallback ?? [],
      total: fallback?.length ?? 0,
      page,
      pageSize,
    })
  }

  // 테마 목록 (클라이언트 필터 탭용)
  const { data: themeRows } = await supabase
    .from('catalog')
    .select('theme')
    .not('theme', 'is', null)
    .limit(500)
  const uniqueThemes = Array.from(
    new Set(
      (themeRows ?? [])
        .map((t: { theme: string | null }) => t.theme)
        .filter((v): v is string => Boolean(v))
    )
  )

  return NextResponse.json({
    items: data ?? [],
    total: count ?? 0,
    page,
    pageSize,
    themes: uniqueThemes,
  })
}
