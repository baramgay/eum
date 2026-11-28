import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getReader } from '@/lib/api/reader'
import { getSubmission } from '@/lib/submission'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const reader = await getReader()
  if (!reader) return NextResponse.json({ error: '인증이 필요합니다' }, { status: 401 })
  const { db: supabase } = reader

  const sub = await getSubmission(supabase, id)
  if (!sub) return NextResponse.json({ error: '제출물을 찾을 수 없습니다' }, { status: 404 })

  const role       = reader.role
  const userTenant = reader.tenantId
  if (role === 'agency' && sub.meta?.tenant_id !== userTenant) {
    return NextResponse.json({ error: '접근 권한이 없습니다' }, { status: 403 })
  }

  // 게스트에는 승인 전 원본 데이터 미리보기를 내보내지 않는다
  return NextResponse.json(reader.guest ? { ...sub, preview: [] } : sub)
}
