/**
 * 온톨로지 그래프 레이아웃 순수 헬퍼
 * D3 의존성 없이 단위 테스트 가능한 함수들
 */

import type { OntologyNode, OntologyEdge } from '@/lib/ontology-utils'
import type { SimulationNodePosition, GraphLayoutType } from './types'

export interface Point {
  x: number
  y: number
}

/** 줌 스케일 k 에 따른 LOD 레벨 */
export type LodLevel = 'full' | 'medium' | 'low' | 'minimal'

export function computeLodLevel(k: number): LodLevel {
  if (k < 0.25) return 'minimal'
  if (k < 0.5) return 'low'
  if (k < 0.85) return 'medium'
  return 'full'
}

/** k 값에 따른 노드 원 스트로크 두께 (LOD) */
export function lodStrokeWidth(k: number, focused: boolean): number {
  if (focused) return 3.5
  if (k < 0.2) return 0.5
  return 1.75
}

/** 노드 라벨 투명도를 LOD, 포커스, 타입, 사용자 설정에 따라 결정 */
export function nodeLabelOpacity(
  d: { obj_id: string; obj_type: string },
  k: number,
  showNodeLabels: boolean,
  focusId: string | null,
  focusNeighbors: Set<string> | null | undefined
): number {
  if (focusId && (d.obj_id === focusId || focusNeighbors?.has(d.obj_id))) return 1
  // 시군(허브)은 항상 라벨 — 그래프 가독성의 앵커
  if (d.obj_type === '시군') return 1
  if (k < 0.28) return 0
  if (focusId && focusNeighbors?.has(d.obj_id)) return 1
  if (k >= 0.95) return 1
  if (k >= 0.55 && showNodeLabels) return 0.92
  if (showNodeLabels) return 0.7
  // 라벨 토글 OFF여도 중간 줌 이상에서는 약한 라벨 노출
  if (k >= 0.85) return 0.45
  return 0
}

/** 관계 라벨 투명도를 LOD, 포커스, 사용자 설정에 따라 결정 */
export function linkLabelOpacity(
  d: { source: string | number | { obj_id: string }; target: string | number | { obj_id: string } },
  k: number,
  showRelLabels: boolean,
  focusId: string | null
): number {
  const s = typeof d.source === 'string' ? d.source : typeof d.source === 'number' ? String(d.source) : d.source.obj_id
  const t = typeof d.target === 'string' ? d.target : typeof d.target === 'number' ? String(d.target) : d.target.obj_id
  if (focusId && (s === focusId || t === focusId)) return k >= 0.45 ? 0.95 : 0
  if (k < 0.7) return 0
  if (k >= 1.4) return showRelLabels ? 0.9 : 0.35
  return showRelLabels ? 0.75 : 0
}

/** 엣지 기본 투명도를 LOD 에 따라 결정 */
export function linkBaseOpacity(k: number): number {
  if (k < 0.25) return 0.22
  if (k < 0.5) return 0.42
  if (k < 0.85) return 0.58
  return 0.72
}

/** 각 노드가 연결된 시군(부모) ID를 찾는다. 없으면 null */
export function findParentSigun(nodeId: string, edges: OntologyEdge[]): string | null {
  for (const e of edges) {
    if (e.src === nodeId && e.dst.startsWith('sigun:')) return e.dst
    if (e.dst === nodeId && e.src.startsWith('sigun:')) return e.src
  }
  return null
}

/** 시군별 클러스터 중심 좌표를 계산 (원형 배치) */
export function computeClusterCenters(
  siguns: string[],
  width: number,
  height: number,
  radius?: number
): Map<string, Point> {
  const cx = width / 2
  const cy = height / 2
  const count = siguns.length
  const r = radius ?? Math.min(width, height) * 0.36
  const map = new Map<string, Point>()
  siguns.forEach((id, i) => {
    const angle = (2 * Math.PI * i) / count - Math.PI / 2
    map.set(id, { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) })
  })
  return map
}

/** 클러스터/은하 레이아웃: 시군을 원에 배치하고 주변에 연결 노드 배치 */
export function computeClusterPositions(
  nodes: OntologyNode[],
  edges: OntologyEdge[],
  width: number,
  height: number,
  spread = 110
): Map<string, Point> {
  const siguns = nodes.filter(n => n.obj_type === '시군').map(n => n.obj_id)
  const centers = computeClusterCenters(siguns, width, height)
  const map = new Map<string, Point>()
  const parentMap = new Map<string, string>()
  nodes.forEach(n => {
    if (n.obj_type !== '시군') {
      const p = findParentSigun(n.obj_id, edges)
      if (p) parentMap.set(n.obj_id, p)
    }
  })

  const childGroups = new Map<string, string[]>()
  parentMap.forEach((sigun, childId) => {
    if (!childGroups.has(sigun)) childGroups.set(sigun, [])
    childGroups.get(sigun)!.push(childId)
  })

  siguns.forEach(id => {
    const c = centers.get(id)!
    map.set(id, { x: c.x, y: c.y })
    const children = childGroups.get(id) ?? []
    children.forEach((childId, i) => {
      const angle = (2 * Math.PI * i) / Math.max(children.length, 1) - Math.PI / 2
      const r = spread * (1 + 0.25 * Math.floor(i / 12))
      map.set(childId, {
        x: c.x + r * Math.cos(angle),
        y: c.y + r * Math.sin(angle),
      })
    })
  })

  // 연결 시군이 없는 고립 노드는 무작위 배치
  nodes.forEach(n => {
    if (!map.has(n.obj_id)) {
      map.set(n.obj_id, { x: width / 2 + (Math.random() - 0.5) * 80, y: height / 2 + (Math.random() - 0.5) * 80 })
    }
  })
  return map
}

/** 노드 차수가 가장 높은 노드를 루트로 선택 (동률 시 첫 번째) */
export function findRootNodeId(nodes: OntologyNode[], edges: OntologyEdge[]): string | null {
  if (nodes.length === 0) return null
  const degree = new Map<string, number>()
  nodes.forEach(n => degree.set(n.obj_id, 0))
  edges.forEach(e => {
    degree.set(e.src, (degree.get(e.src) ?? 0) + 1)
    degree.set(e.dst, (degree.get(e.dst) ?? 0) + 1)
  })
  let rootId: string | null = null
  let max = -1
  for (const n of nodes) {
    const d = degree.get(n.obj_id) ?? 0
    if (d > max) {
      max = d
      rootId = n.obj_id
    }
  }
  return rootId
}

export interface HierarchyNode {
  id: string
  children: HierarchyNode[]
}

/** 방향 그래프를 루트 기반 트리로 변환 (사이클은 이미 방문한 노드 무시) */
export function buildHierarchy(
  nodes: OntologyNode[],
  edges: OntologyEdge[],
  rootId?: string | null
): HierarchyNode {
  const root = rootId ?? findRootNodeId(nodes, edges) ?? nodes[0].obj_id
  const nodeSet = new Set(nodes.map(n => n.obj_id))
  const adj = new Map<string, string[]>()
  nodes.forEach(n => adj.set(n.obj_id, []))
  edges.forEach(e => {
    if (nodeSet.has(e.src) && nodeSet.has(e.dst)) {
      adj.get(e.src)?.push(e.dst)
      adj.get(e.dst)?.push(e.src)
    }
  })

  const visited = new Set<string>()
  function walk(id: string): { id: string; children: ReturnType<typeof walk>[] } {
    visited.add(id)
    const children = (adj.get(id) ?? [])
      .filter(child => !visited.has(child))
      .map(child => walk(child))
    return { id, children }
  }

  const tree = walk(root)

  // 루트에서 닿지 않은 노드는 루트의 형제(자식)로 편입
  nodes.forEach(n => {
    if (!visited.has(n.obj_id)) {
      tree.children.push({ id: n.obj_id, children: [] })
      visited.add(n.obj_id)
    }
  })

  return tree
}

/** props 문자열에서 geo 좌표(lat/lng) 추출 */
export function extractGeoCoord(props: string): { lat: number; lng: number } | null {
  const m = props.match(/lat=(-?\d+\.?\d*)/i)
  const n = props.match(/lng=(-?\d+\.?\d*)/i)
  if (!m || !n) return null
  const lat = parseFloat(m[1])
  const lng = parseFloat(n[1])
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null
  return { lat, lng }
}

/** props 문자열에서 연도(year) 추출 */
export function extractYear(props: string): number | null {
  const m = props.match(/year=(\d{4})/i) ?? props.match(/(\d{4})/)
  if (!m) return null
  const y = parseInt(m[1], 10)
  if (Number.isNaN(y)) return null
  return y
}

/** 레이아웃별 지원 여부: geo는 좌표 속성 노드가 1개 이상 있어야 한다 */
export function supportsLayout(layout: GraphLayoutType, nodes: OntologyNode[]): boolean {
  if (layout === 'geo') return nodes.some(n => extractGeoCoord(n.props) !== null)
  return true
}

/** Geo 레이아웃용 격자/배경선 (D3 의존성 없음) */
export interface GeoGridLine {
  x1: number
  y1: number
  x2: number
  y2: number
}
export interface GeoGridLabel {
  x: number
  y: number
  text: string
}
export function buildGeoGrid(width: number, height: number, steps = 5): { lines: GeoGridLine[]; labels: GeoGridLabel[] } {
  const lines: GeoGridLine[] = []
  const labels: GeoGridLabel[] = []
  const xStep = width / steps
  const yStep = height / steps
  for (let i = 1; i < steps; i++) {
    const x = i * xStep
    const y = i * yStep
    lines.push({ x1: x, y1: 0, x2: x, y2: height })
    lines.push({ x1: 0, y1: y, x2: width, y2: y })
  }
  labels.push({ x: width - 12, y: height - 12, text: 'Geo' })
  return { lines, labels }
}

/** BFS shortest path between two nodes (undirected) */
export function bfsPath(srcId: string, dstId: string, edges: OntologyEdge[]): string[] | null {
  if (srcId === dstId) return [srcId]
  const adj = new Map<string, string[]>()
  edges.forEach(e => {
    if (!adj.has(e.src)) adj.set(e.src, [])
    if (!adj.has(e.dst)) adj.set(e.dst, [])
    adj.get(e.src)!.push(e.dst)
    adj.get(e.dst)!.push(e.src)
  })
  const visited = new Set<string>([srcId])
  const parent = new Map<string, string>()
  const queue = [srcId]
  while (queue.length > 0) {
    const curr = queue.shift()!
    for (const next of adj.get(curr) ?? []) {
      if (visited.has(next)) continue
      visited.add(next)
      parent.set(next, curr)
      if (next === dstId) {
        const path: string[] = []
        let c: string | undefined = dstId
        while (c !== undefined) { path.unshift(c); c = parent.get(c) }
        return path
      }
      queue.push(next)
    }
  }
  return null
}

/** Worker 결과/기타 초기 위치를 SimNode 포맷으로 변환 */
export function normalizePositions(
  nodes: OntologyNode[],
  positions?: SimulationNodePosition[]
): Map<string, SimulationNodePosition> {
  const map = new Map<string, SimulationNodePosition>()
  positions?.forEach(p => map.set(p.obj_id, p))
  return map
}
