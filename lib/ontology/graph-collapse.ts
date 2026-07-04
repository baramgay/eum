import type { OntologyNode, OntologyEdge } from '@/lib/ontology-utils'
import { findParentSigun } from '@/lib/ontology/layout-helpers'

// 시군 메타노드 소속 표시용 마커 — drawFrame에서 정규식으로 파싱
export const COLLAPSED_MEMBERS_KEY = '__collapsed_members='
// 소속 노드의 유형별 구성 — "유형:개수,유형:개수" 형태로 인코딩
export const COLLAPSED_BREAKDOWN_KEY = '__collapsed_breakdown='

export function parseCollapsedMemberCount(props: string): number {
  const idx = props.indexOf(COLLAPSED_MEMBERS_KEY)
  if (idx === -1) return 0
  const n = parseInt(props.slice(idx + COLLAPSED_MEMBERS_KEY.length), 10)
  return Number.isFinite(n) ? n : 0
}

export function parseCollapsedBreakdown(props: string): Array<{ type: string; count: number }> {
  const idx = props.indexOf(COLLAPSED_BREAKDOWN_KEY)
  if (idx === -1) return []
  const rest = props.slice(idx + COLLAPSED_BREAKDOWN_KEY.length)
  const chunk = rest.split(' ')[0]
  return chunk
    .split(',')
    .map(part => {
      const [type, countStr] = part.split(':')
      const count = parseInt(countStr, 10)
      return type && Number.isFinite(count) ? { type, count } : null
    })
    .filter((v): v is { type: string; count: number } => v !== null)
}

/**
 * 미확장 시군에 소속된 노드를 숨기고 해당 시군을 메타노드로 대체.
 * 확장된 시군은 소속 노드를 그대로 노출.
 */
export function buildCollapsedView(
  nodes: OntologyNode[],
  edges: OntologyEdge[],
  expandedSiguns: Set<string>
): { nodes: OntologyNode[]; edges: OntologyEdge[] } {
  const isSigun = (n: OntologyNode) => n.obj_type === '시군'
  const parentOf = new Map<string, string | null>()
  nodes.forEach(n => parentOf.set(n.obj_id, isSigun(n) ? null : findParentSigun(n.obj_id, edges)))

  const hidden = new Set<string>()
  nodes.forEach(n => {
    if (isSigun(n)) return
    const parent = parentOf.get(n.obj_id)
    if (parent && !expandedSiguns.has(parent)) hidden.add(n.obj_id)
  })

  const memberCount = new Map<string, number>()
  const memberBreakdown = new Map<string, Map<string, number>>()
  const nodeById = new Map(nodes.map(n => [n.obj_id, n]))
  hidden.forEach(id => {
    const parent = parentOf.get(id)
    if (!parent) return
    memberCount.set(parent, (memberCount.get(parent) ?? 0) + 1)
    const type = nodeById.get(id)?.obj_type ?? '기타'
    const byType = memberBreakdown.get(parent) ?? new Map<string, number>()
    byType.set(type, (byType.get(type) ?? 0) + 1)
    memberBreakdown.set(parent, byType)
  })

  const resultNodes: OntologyNode[] = nodes
    .filter(n => !hidden.has(n.obj_id))
    .map(n => {
      if (!isSigun(n)) return n
      const count = memberCount.get(n.obj_id) ?? 0
      if (count === 0) return n
      const breakdown = Array.from(memberBreakdown.get(n.obj_id)?.entries() ?? [])
        .sort((a, b) => b[1] - a[1])
        .map(([type, c]) => `${type}:${c}`)
        .join(',')
      return {
        ...n,
        props: `${n.props} ${COLLAPSED_MEMBERS_KEY}${count} ${COLLAPSED_BREAKDOWN_KEY}${breakdown}`,
      }
    })

  const resolve = (id: string): string => (hidden.has(id) ? parentOf.get(id) ?? id : id)

  const edgeMap = new Map<string, OntologyEdge>()
  edges.forEach(e => {
    const src = resolve(e.src)
    const dst = resolve(e.dst)
    if (src === dst) return
    const key = `${src}|${e.rel}|${dst}`
    const existing = edgeMap.get(key)
    if (existing) existing.weight += e.weight
    else edgeMap.set(key, { src, rel: e.rel, dst, weight: e.weight })
  })

  return { nodes: resultNodes, edges: Array.from(edgeMap.values()) }
}

/** sourceId로부터 BFS 홉 수 계산 (양방향, maxHops까지) */
export function bfsHopsFrom(sourceId: string, edges: OntologyEdge[], maxHops: number): Map<string, number> {
  const adj = new Map<string, Set<string>>()
  const addEdge = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, new Set())
    adj.get(a)!.add(b)
  }
  edges.forEach(e => {
    addEdge(e.src, e.dst)
    addEdge(e.dst, e.src)
  })

  const hops = new Map<string, number>([[sourceId, 0]])
  let frontier = [sourceId]
  for (let hop = 1; hop <= maxHops && frontier.length > 0; hop++) {
    const next: string[] = []
    frontier.forEach(id => {
      adj.get(id)?.forEach(nb => {
        if (!hops.has(nb)) {
          hops.set(nb, hop)
          next.push(nb)
        }
      })
    })
    frontier = next
  }
  return hops
}
