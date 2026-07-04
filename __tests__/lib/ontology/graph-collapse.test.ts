import {
  buildCollapsedView,
  bfsHopsFrom,
  parseCollapsedMemberCount,
  parseCollapsedBreakdown,
} from '@/lib/ontology/graph-collapse'
import type { OntologyNode, OntologyEdge } from '@/lib/ontology-utils'

function node(obj_id: string, obj_type: string): OntologyNode {
  return { obj_id, obj_type, label: obj_id, props: '' } as OntologyNode
}

describe('buildCollapsedView', () => {
  const nodes: OntologyNode[] = [
    node('sigun:1', '시군'),
    node('sigun:2', '시군'),
    node('pop:1', '청년인구'),
    node('pop:2', '청년인구'),
    node('biz:1', '사업체'),
  ]
  const edges: OntologyEdge[] = [
    { src: 'sigun:1', rel: 'has', dst: 'pop:1', weight: 1 },
    { src: 'sigun:1', rel: 'has', dst: 'pop:2', weight: 1 },
    { src: 'sigun:1', rel: 'has', dst: 'biz:1', weight: 1 },
  ]

  it('collapses unexpanded 시군 children into the parent meta-node', () => {
    const { nodes: result } = buildCollapsedView(nodes, edges, new Set())
    const ids = result.map(n => n.obj_id)
    expect(ids).not.toContain('pop:1')
    expect(ids).not.toContain('biz:1')
    expect(ids).toContain('sigun:1')
    expect(ids).toContain('sigun:2')
  })

  it('injects member count and type breakdown onto the collapsed 시군 props', () => {
    const { nodes: result } = buildCollapsedView(nodes, edges, new Set())
    const sigun1 = result.find(n => n.obj_id === 'sigun:1')!
    expect(parseCollapsedMemberCount(sigun1.props ?? '')).toBe(3)
    const breakdown = parseCollapsedBreakdown(sigun1.props ?? '')
    const byType = Object.fromEntries(breakdown.map(b => [b.type, b.count]))
    expect(byType['청년인구']).toBe(2)
    expect(byType['사업체']).toBe(1)
  })

  it('leaves expanded 시군 untouched with no member marker', () => {
    const { nodes: result } = buildCollapsedView(nodes, edges, new Set(['sigun:1']))
    const ids = result.map(n => n.obj_id)
    expect(ids).toContain('pop:1')
    expect(ids).toContain('biz:1')
    const sigun1 = result.find(n => n.obj_id === 'sigun:1')!
    expect(parseCollapsedMemberCount(sigun1.props ?? '')).toBe(0)
  })

  it('parseCollapsedMemberCount/Breakdown return empty for plain props', () => {
    expect(parseCollapsedMemberCount('')).toBe(0)
    expect(parseCollapsedBreakdown('')).toEqual([])
  })
})

describe('bfsHopsFrom', () => {
  const edges: OntologyEdge[] = [
    { src: 'a', rel: 'r', dst: 'b', weight: 1 },
    { src: 'b', rel: 'r', dst: 'c', weight: 1 },
    { src: 'c', rel: 'r', dst: 'd', weight: 1 },
  ]

  it('computes hop distance bidirectionally up to maxHops', () => {
    const hops = bfsHopsFrom('b', edges, 2)
    expect(hops.get('b')).toBe(0)
    expect(hops.get('a')).toBe(1)
    expect(hops.get('c')).toBe(1)
    expect(hops.get('d')).toBe(2)
  })
})
