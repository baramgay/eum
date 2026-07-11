import {
  computeLodLevel,
  lodStrokeWidth,
  nodeLabelOpacity,
  linkLabelOpacity,
  findRootNodeId,
  buildHierarchy,
  extractGeoCoord,
  extractYear,
  supportsLayout,
  computeClusterPositions,
  buildGeoGrid,
} from '@/lib/ontology/layout-helpers'
import type { OntologyNode, OntologyEdge } from '@/lib/ontology-utils'

function makeNode(obj_id: string, obj_type = '개체', props = '', label = obj_id): OntologyNode {
  return { obj_id, label, obj_type, props }
}

function makeEdge(src: string, dst: string, rel = '연결', weight = 1): OntologyEdge {
  return { src, dst, rel, weight }
}

describe('computeLodLevel', () => {
  it.each([
    [0.1, 'minimal'],
    [0.24, 'minimal'],
    [0.25, 'low'],
    [0.3, 'low'],
    [0.45, 'low'],
    [0.5, 'medium'],
    [0.84, 'medium'],
    [0.85, 'full'],
    [1.5, 'full'],
  ])('k=%s → %s', (k, expected) => {
    expect(computeLodLevel(k)).toBe(expected)
  })
})

describe('lodStrokeWidth', () => {
  it('focused node keeps thick stroke regardless of zoom', () => {
    expect(lodStrokeWidth(0.1, true)).toBe(3.5)
    expect(lodStrokeWidth(2, true)).toBe(3.5)
  })

  it('non-focused node keeps thin stroke at all zoom levels', () => {
    expect(lodStrokeWidth(0.15, false)).toBe(0.5)
    expect(lodStrokeWidth(0.25, false)).toBe(1.75)
    expect(lodStrokeWidth(1, false)).toBe(1.75)
  })
})

describe('nodeLabelOpacity', () => {
  const baseNode = { obj_id: 'a', obj_type: '개체' }
  const sggNode = { obj_id: 'b', obj_type: '시군' }

  it('focus overrides LOD', () => {
    expect(nodeLabelOpacity(baseNode, 0.1, false, 'a', new Set())).toBe(1)
  })

  it('neighbor overrides LOD', () => {
    expect(nodeLabelOpacity(baseNode, 0.1, false, 'x', new Set(['a']))).toBe(1)
  })

  it('shows 시군 labels even below k=0.35 (default collapsed view is 시군-only)', () => {
    expect(nodeLabelOpacity(sggNode, 0.34, false, null, null)).toBe(1)
  })

  it('hides non-시군 labels below k=0.28', () => {
    expect(nodeLabelOpacity(baseNode, 0.27, false, null, null)).toBe(0)
  })

  it('shows 시군 labels from low zoom; non-시군 need zoom or toggle', () => {
    expect(nodeLabelOpacity(sggNode, 0.35, false, null, null)).toBe(1)
    expect(nodeLabelOpacity(baseNode, 0.35, false, null, null)).toBe(0)
  })

  it('shows 시군 labels at normal zoom', () => {
    expect(nodeLabelOpacity(sggNode, 1, false, null, null)).toBe(1)
  })

  it('shows labels when zoom is high', () => {
    expect(nodeLabelOpacity(baseNode, 1, false, null, null)).toBe(1)
  })

  it('shows labels when user toggles them at medium zoom', () => {
    expect(nodeLabelOpacity(baseNode, 0.7, true, null, null)).toBe(0.92)
  })

  it('shows faint labels at high zoom even when toggle is off', () => {
    expect(nodeLabelOpacity(baseNode, 0.9, false, null, null)).toBe(0.45)
  })
})

describe('linkLabelOpacity', () => {
  const link = { source: 'a', target: 'b' }

  it('focus overrides LOD only above k=0.45', () => {
    expect(linkLabelOpacity(link, 0.5, false, 'a')).toBe(0.95)
    expect(linkLabelOpacity(link, 0.1, false, 'a')).toBe(0)
  })

  it('hides all link labels below k=0.7', () => {
    expect(linkLabelOpacity(link, 0.69, true, null)).toBe(0)
  })

  it('shows link labels when toggled at normal zoom', () => {
    expect(linkLabelOpacity(link, 1, true, null)).toBe(0.75)
  })

  it('shows faint link labels at high zoom even when toggle is off', () => {
    expect(linkLabelOpacity(link, 1.6, false, null)).toBe(0.35)
  })
})

describe('findRootNodeId', () => {
  it('returns null for empty nodes', () => {
    expect(findRootNodeId([], [])).toBeNull()
  })

  it('selects highest-degree node', () => {
    const nodes = [makeNode('a'), makeNode('b'), makeNode('c')]
    const edges = [makeEdge('a', 'b'), makeEdge('a', 'c'), makeEdge('b', 'c')]
    expect(findRootNodeId(nodes, edges)).toBe('a')
  })

  it('falls back to first node when no edges', () => {
    const nodes = [makeNode('x'), makeNode('y')]
    expect(findRootNodeId(nodes, [])).toBe('x')
  })
})

describe('buildHierarchy', () => {
  it('builds a tree from connected graph', () => {
    const nodes = [makeNode('a'), makeNode('b'), makeNode('c'), makeNode('d')]
    const edges = [makeEdge('a', 'b'), makeEdge('a', 'c'), makeEdge('c', 'd')]
    const tree = buildHierarchy(nodes, edges, 'a')
    expect(tree.id).toBe('a')
    const childIds = tree.children.map(c => c.id)
    expect(childIds).toContain('b')
    expect(childIds).toContain('c')
    const cTree = tree.children.find(c => c.id === 'c')
    expect(cTree?.children.map(c => c.id)).toContain('d')
  })

  it('attaches disconnected nodes as root children', () => {
    const nodes = [makeNode('a'), makeNode('b'), makeNode('c')]
    const edges = [makeEdge('a', 'b')]
    const tree = buildHierarchy(nodes, edges, 'a')
    const childIds = tree.children.map(c => c.id)
    expect(childIds).toContain('b')
    expect(childIds).toContain('c')
  })
})

describe('extractGeoCoord', () => {
  it.each([
    ['lat=37.5;lng=127.0', 37.5, 127.0],
    ['LAT=35.1;LNG=129.0', 35.1, 129.0],
    ['name=foo;lat=33;lng=120', 33, 120],
  ])('parses %s', (props, lat, lng) => {
    expect(extractGeoCoord(props)).toEqual({ lat, lng })
  })

  it('returns null when missing', () => {
    expect(extractGeoCoord('year=2020')).toBeNull()
  })
})

describe('extractYear', () => {
  it.each([
    ['year=2020', 2020],
    ['created=2021-01-01', 2021],
  ])('parses %s', (props, year) => {
    expect(extractYear(props)).toBe(year)
  })

  it('returns null when missing', () => {
    expect(extractYear('lat=37.5')).toBeNull()
  })
})

describe('cluster layouts', () => {
  const siguns = [makeNode('sigun:A', '시군'), makeNode('sigun:B', '시군')]
  const children = [makeNode('child:A1', '도메인'), makeNode('child:B1', '도메인'), makeNode('child:A2', '도메인')]
  const edges: OntologyEdge[] = [
    makeEdge('sigun:A', 'child:A1'),
    makeEdge('sigun:A', 'child:A2'),
    makeEdge('sigun:B', 'child:B1'),
  ]
  const nodes = [...siguns, ...children]

  it('computeClusterPositions places 시군 apart and children around them', () => {
    const pos = computeClusterPositions(nodes, edges, 800, 600, 100)
    const a = pos.get('sigun:A')!
    const b = pos.get('sigun:B')!
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(100)
    const a1 = pos.get('child:A1')!
    expect(Math.hypot(a1.x - a.x, a1.y - a.y)).toBeGreaterThan(50)
  })
})

describe('supportsLayout', () => {
  it('geo 레이아웃은 좌표 속성 노드가 있어야 지원한다', () => {
    const geoNodes = [{ obj_id: 'a', obj_type: '시군', label: 'A', props: 'lat=35.2;lng=128.6' }] as OntologyNode[]
    expect(supportsLayout('geo', geoNodes)).toBe(true)
    const noGeo = [{ obj_id: 'b', obj_type: '정책', label: 'B', props: '' }] as OntologyNode[]
    expect(supportsLayout('geo', noGeo)).toBe(false)
  })

  it('force와 hierarchical은 항상 지원한다', () => {
    const nodes = [{ obj_id: 'a', obj_type: '정책', label: 'A', props: '' }] as OntologyNode[]
    expect(supportsLayout('force', nodes)).toBe(true)
    expect(supportsLayout('hierarchical', nodes)).toBe(true)
  })
})

describe('buildGeoGrid', () => {
  it('returns grid lines and a label', () => {
    const { lines, labels } = buildGeoGrid(800, 600)
    expect(lines.length).toBeGreaterThan(0)
    expect(labels.length).toBe(1)
    expect(labels[0].text).toBe('Geo')
  })

  it('grid lines stay inside bounds', () => {
    const { lines } = buildGeoGrid(800, 600)
    lines.forEach(l => {
      expect(l.x1).toBeGreaterThanOrEqual(0)
      expect(l.x2).toBeLessThanOrEqual(800)
      expect(l.y1).toBeGreaterThanOrEqual(0)
      expect(l.y2).toBeLessThanOrEqual(600)
    })
  })
})
