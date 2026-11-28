import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getReader } from '@/lib/api/reader'
import { computeIndicators } from '@/lib/evaluation'
import { isPrivilegedRole } from '@/lib/api/auth'

let _cache: { data: unknown; ts: number } | null = null
const CACHE_TTL = 5 * 60 * 1000

export async function GET(req: NextRequest) {
  const reader = await getReader()
  if (!reader) return NextResponse.json({ error: '인증 필요' }, { status: 401 })
  const { db: supabase } = reader

  const tenantId = reader.seeAll
    ? req.nextUrl.searchParams.get('tenant_id') ?? undefined
    : reader.tenantId

  if (!tenantId && _cache && Date.now() - _cache.ts < CACHE_TTL) {
    return NextResponse.json(_cache.data)
  }

  const result = await computeIndicators(supabase, tenantId)
  if (!tenantId) _cache = { data: result, ts: Date.now() }

  return NextResponse.json(result)
}
