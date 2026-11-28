import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getReader } from '@/lib/api/reader'
import { checkDatasetAccess } from '@/lib/api/auth'

export async function GET(req: NextRequest) {
  const datasetId = req.nextUrl.searchParams.get('dataset_id')
  if (!datasetId) return NextResponse.json({ checked_ids: [] })

  const reader = await getReader()
  if (!reader) return NextResponse.json({ error: '인증이 필요합니다' }, { status: 401 })
  const { db: supabase, user } = reader

  const access = await checkDatasetAccess(supabase, user, datasetId)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  const { data } = await supabase
    .from('quality_checklist_state')
    .select('checked_ids')
    .eq('dataset_id', datasetId)
    .maybeSingle()
  return NextResponse.json({ checked_ids: data?.checked_ids ?? [] })
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  if (!body?.dataset_id) return NextResponse.json({ error: 'dataset_id required' }, { status: 400 })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다' }, { status: 401 })

  const access = await checkDatasetAccess(supabase, user, body.dataset_id)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  const { error } = await supabase
    .from('quality_checklist_state')
    .upsert({
      dataset_id: body.dataset_id,
      checked_ids: body.checked_ids ?? [],
      updated_at: new Date().toISOString(),
    })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
