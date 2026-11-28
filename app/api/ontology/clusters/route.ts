import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getReader } from '@/lib/api/reader'
import { detectCommunities } from '@/lib/ontology/graph-algorithms'

export async function GET(req: Request) {
  const reader = await getReader()
  if (!reader) {
    return NextResponse.json({ error: '인증이 필요합니다' }, { status: 401 })
  }
  const { db: supabase, user } = reader

  const { searchParams } = new URL(req.url)
  const top = Math.min(parseInt(searchParams.get('top') ?? '20', 10), 100)

  const [{ data: nodes }, { data: edges }] = await Promise.all([
    supabase.from('onto_objects').select('obj_id,obj_type,label,props'),
    supabase.from('onto_links').select('src,rel,dst,weight'),
  ])

  if (!nodes?.length) {
    return NextResponse.json({ error: '그래프 데이터가 없습니다' }, { status: 404 })
  }

  const communities = detectCommunities(nodes, edges ?? [])
    .sort((a, b) => b.size - a.size)
    .slice(0, top)

  return NextResponse.json({
    communityCount: communities.length,
    totalNodes: nodes.length,
    totalEdges: edges?.length ?? 0,
    communities,
  })
}
