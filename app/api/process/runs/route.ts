import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getReader } from '@/lib/api/reader'

export async function GET() {
  const reader = await getReader()
  if (!reader) return NextResponse.json({ error: '인증이 필요합니다' }, { status: 401 })
  const { db: supabase } = reader

  const userTenant = reader.tenantId

  let query = supabase
    .from('processing_runs')
    .select('id,pipeline_id,tenant_id,status,input_rows,output_rows,error_rows,error_log,started_at,finished_at')
    .order('started_at', { ascending: false })
    .limit(20)

  if (!reader.seeAll) {
    query = query.eq('tenant_id', userTenant ?? '')
  }

  const { data, error } = await query
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  // 게스트에는 가공 오류 원문(행 값이 섞일 수 있음)을 숨긴다
  return NextResponse.json(reader.guest ? (data ?? []).map(r => ({ ...r, error_log: null })) : data ?? [])
}
