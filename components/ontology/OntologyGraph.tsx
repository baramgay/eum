'use client'

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { select } from 'd3-selection'
import { zoom, zoomIdentity } from 'd3-zoom'
import type { ZoomBehavior, ZoomTransform } from 'd3-zoom'
import { drag } from 'd3-drag'
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceX,
  forceY,
  forceCollide,
} from 'd3-force'
import { extent } from 'd3-array'
import { scaleLinear } from 'd3-scale'
import { hierarchy, tree } from 'd3-hierarchy'
import { quadtree, type Quadtree } from 'd3-quadtree'
import dynamic from 'next/dynamic'
import { Btn } from '@/components/ui'
import { useTheme } from '@/components/theme/ThemeProvider'

// Kakao SDK는 브라우저 전용이므로 SSR 제외
const KakaoOntologyMap = dynamic(() => import('@/components/ontology/KakaoOntologyMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-gray-50 dark:bg-gray-900 text-xs text-gray-500 dark:text-gray-400">
      지도 모듈 불러오는 중...
    </div>
  ),
})
import type { OntologyNode, OntologyEdge } from '@/lib/ontology-utils'
import { parseProps } from '@/lib/ontology-utils'
import type { GraphLayoutType, AnalyticsResult } from '@/lib/ontology/types'
import {
  buildHierarchy,
  findRootNodeId,
  extractGeoCoord,
  extractYear,
  supportsLayout,
  computeClusterPositions,
  nodeLabelOpacity,
  linkLabelOpacity,
  lodStrokeWidth,
  linkBaseOpacity,
  buildGeoGrid,
  bfsPath,
  findParentSigun,
} from '@/lib/ontology/layout-helpers'
import GraphToolbar from './GraphToolbar'
import MiniMap from './MiniMap'
import {
  useGraphState,
  baseNodeRadius,
} from './hooks'
import type { SimNode, SimLink } from './hooks'
import {
  buildCollapsedView,
  bfsHopsFrom,
  parseCollapsedMemberCount,
  parseCollapsedBreakdown,
} from '@/lib/ontology/graph-collapse'

const DEFAULT_NODE_COLOR = '#64748B'
const DEFAULT_EDGE_COLOR = '#94A3B8'
const WORKER_THRESHOLD = 800

// 엣지 히트 인덱스: 엣지를 EDGE_SAMPLE_STEP(px) 간격 표본점으로 분해해 색인.
// 표본 개수는 MAX_EDGE_SAMPLES로 상한(성능 보호) — 상한에 걸리면 실제 표본 간격이
// EDGE_SAMPLE_STEP보다 커지므로, getEdgeAt의 탐색 반경은 반드시 실제 간격(스팬별
// maxSampleSpacingRef)을 반영해야 긴 엣지에서 표본 누락(hit-miss)이 없다.
const EDGE_SAMPLE_STEP = 24
const MAX_EDGE_SAMPLES = 24
interface EdgeSample { x: number; y: number; linkIndex: number }

const ACCENT_COLOR = '#4F46E5'
const HUB_NODE_COLOR = '#64748B'
const NORMAL_NODE_COLOR = '#94A3B8'
const COMMUNITY_PALETTE = [
  'rgba(79,70,229,0.18)',
  'rgba(219,39,119,0.16)',
  'rgba(13,148,136,0.16)',
  'rgba(217,119,6,0.16)',
  'rgba(37,99,235,0.16)',
  'rgba(124,58,237,0.16)',
  'rgba(220,38,38,0.14)',
  'rgba(22,163,74,0.16)',
]

/** hex → rgba */
function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  if (h.length !== 6) return `rgba(100,116,139,${alpha})`
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

/** hex 밝게 (하이라이트 그라데이션용) */
function lightenHex(hex: string, amount = 0.35): string {
  const h = hex.replace('#', '')
  if (h.length !== 6) return hex
  const mix = (c: number) => Math.min(255, Math.round(c + (255 - c) * amount))
  const r = mix(parseInt(h.slice(0, 2), 16))
  const g = mix(parseInt(h.slice(2, 4), 16))
  const b = mix(parseInt(h.slice(4, 6), 16))
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}

/** hex 어둡게 */
function darkenHex(hex: string, amount = 0.22): string {
  const h = hex.replace('#', '')
  if (h.length !== 6) return hex
  const mix = (c: number) => Math.max(0, Math.round(c * (1 - amount)))
  const r = mix(parseInt(h.slice(0, 2), 16))
  const g = mix(parseInt(h.slice(2, 4), 16))
  const b = mix(parseInt(h.slice(4, 6), 16))
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}

interface Props {
  nodes: OntologyNode[]
  edges: OntologyEdge[]
  width?: number
  height?: number
  selectedId?: string | null
  onSelect?: (node: OntologyNode | null) => void
  onDoubleClick?: (node: OntologyNode) => void
  relationFilter?: string[]
  layout?: GraphLayoutType
  onLayoutChange?: (layout: GraphLayoutType) => void
  analysisResult?: AnalyticsResult | null
  /** 부모 컨테이너를 꽉 채우는 몰입형 모드 */
  fillContainer?: boolean
}

// ─── Canvas drawing helpers ───────────────────────────────────────────────────

function drawArrow(
  ctx: CanvasRenderingContext2D,
  cpx: number,
  cpy: number,
  tx: number,
  ty: number,
  size = 7
) {
  const angle = Math.atan2(ty - cpy, tx - cpx)
  ctx.beginPath()
  ctx.moveTo(tx, ty)
  ctx.lineTo(tx - size * Math.cos(angle - 0.38), ty - size * Math.sin(angle - 0.38))
  ctx.lineTo(tx - size * Math.cos(angle + 0.38), ty - size * Math.sin(angle + 0.38))
  ctx.closePath()
  ctx.fill()
}

/** 노드 원 가장자리에서 시작/끝나도록 엔드포인트 보정 */
function edgeEndpoints(
  sx: number, sy: number, tx: number, ty: number,
  sr: number, tr: number
) {
  const dx = tx - sx
  const dy = ty - sy
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const pad = Math.min(sr + tr + 2, len * 0.42)
  return {
    x1: sx + ux * Math.min(sr + 0.5, pad),
    y1: sy + uy * Math.min(sr + 0.5, pad),
    x2: tx - ux * Math.min(tr + 0.5, pad),
    y2: ty - uy * Math.min(tr + 0.5, pad),
  }
}

function drawEdge(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  curvature = 0.15,
  side = 1,
  k = 1,
  showArrow = true
) {
  const mx = (sx + tx) / 2
  const my = (sy + ty) / 2
  const dx = tx - sx
  const dy = ty - sy
  const cpx = mx - dy * curvature * side
  const cpy = my + dx * curvature * side
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  ctx.quadraticCurveTo(cpx, cpy, tx, ty)
  ctx.stroke()
  if (showArrow && k > 0.55) drawArrow(ctx, cpx, cpy, tx, ty, k > 1.2 ? 8 : 6.5)
}

function makeDotGridPattern(
  ctx: CanvasRenderingContext2D,
  spacing: number,
  dpr: number,
  dotColor: string
): CanvasPattern | null {
  const tileSize = Math.max(4, Math.round(spacing * dpr))
  const offscreen = document.createElement('canvas')
  offscreen.width = tileSize
  offscreen.height = tileSize
  const octx = offscreen.getContext('2d')
  if (!octx) return null
  octx.fillStyle = dotColor
  octx.beginPath()
  octx.arc(tileSize / 2, tileSize / 2, Math.max(1, 1.15 * dpr), 0, Math.PI * 2)
  octx.fill()
  return ctx.createPattern(offscreen, 'repeat')
}

function drawCanvasBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  k: number,
  tx: number,
  ty: number,
  patternRef: { current: CanvasPattern | null },
  dprRef: { current: number },
  isDark: boolean
) {
  // 베이스 + 은은한 방사형 비네트
  const base = isDark ? '#0B1220' : '#F4F6FA'
  ctx.fillStyle = base
  ctx.fillRect(0, 0, width, height)

  const grad = ctx.createRadialGradient(
    width * 0.5, height * 0.42, Math.min(width, height) * 0.08,
    width * 0.5, height * 0.5, Math.max(width, height) * 0.72
  )
  if (isDark) {
    grad.addColorStop(0, 'rgba(30,41,59,0.55)')
    grad.addColorStop(0.55, 'rgba(15,23,42,0.2)')
    grad.addColorStop(1, 'rgba(2,6,23,0.55)')
  } else {
    grad.addColorStop(0, 'rgba(255,255,255,0.85)')
    grad.addColorStop(0.5, 'rgba(241,245,249,0.35)')
    grad.addColorStop(1, 'rgba(226,232,240,0.65)')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, width, height)

  // 점 격자
  const dpr = window.devicePixelRatio || 1
  const spacing = 28 * k
  const dotColor = isDark ? 'rgba(148,163,184,0.07)' : 'rgba(15,23,42,0.045)'
  if (patternRef.current === null || dprRef.current !== dpr) {
    patternRef.current = makeDotGridPattern(ctx, spacing / Math.max(k, 0.01), dpr, dotColor)
    dprRef.current = dpr
  }
  const pattern = patternRef.current
  if (!pattern) return
  const ox = ((tx % spacing) + spacing) % spacing - spacing / 2
  const oy = ((ty % spacing) + spacing) % spacing - spacing / 2
  ctx.save()
  ctx.translate(ox, oy)
  ctx.fillStyle = pattern
  ctx.fillRect(-spacing, -spacing, width + spacing * 2, height + spacing * 2)
  ctx.restore()
}

function drawNodeDisc(
  ctx: CanvasRenderingContext2D,
  nx: number,
  ny: number,
  r: number,
  color: string,
  isDark: boolean,
  isFocus: boolean,
  isHub: boolean
) {
  // 소프트 그림자
  ctx.save()
  ctx.shadowColor = isDark ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.18)'
  ctx.shadowBlur = isFocus ? 14 : isHub ? 10 : 6
  ctx.shadowOffsetY = isFocus ? 3 : 2
  ctx.beginPath()
  ctx.arc(nx, ny, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()

  // 방사형 그라데이션 본체
  const g = ctx.createRadialGradient(
    nx - r * 0.35, ny - r * 0.4, r * 0.08,
    nx, ny, r
  )
  g.addColorStop(0, lightenHex(color, 0.42))
  g.addColorStop(0.55, color)
  g.addColorStop(1, darkenHex(color, 0.18))
  ctx.beginPath()
  ctx.arc(nx, ny, r, 0, Math.PI * 2)
  ctx.fillStyle = g
  ctx.fill()

  // 상단 하이라이트 아크
  ctx.beginPath()
  ctx.arc(nx, ny, r * 0.78, -Math.PI * 0.95, -Math.PI * 0.15)
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.55)'
  ctx.lineWidth = Math.max(1, r * 0.12)
  ctx.lineCap = 'round'
  ctx.stroke()
  ctx.lineCap = 'butt'
}

// ─── Node status helpers ──────────────────────────────────────────────────────

function parseNodeStatus(props: string): 'error' | 'stale' | 'building' | 'ok' {
  const lower = props.toLowerCase()
  if (lower.includes('status=error') || lower.includes('오류')) return 'error'
  if (lower.includes('status=stale') || lower.includes('만료') || lower.includes('미갱신')) return 'stale'
  if (lower.includes('status=building') || lower.includes('수집중') || lower.includes('처리중')) return 'building'
  return 'ok'
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function OntologyGraph({
  nodes,
  edges,
  width: widthProp = 900,
  height: heightProp = 640,
  selectedId,
  onSelect,
  onDoubleClick,
  relationFilter,
  layout: layoutProp = 'force',
  onLayoutChange,
  analysisResult = null,
  fillContainer = false,
}: Props) {
  const { resolvedTheme } = useTheme()
  const themeRef = useRef<'light' | 'dark'>('light')
  useEffect(() => { themeRef.current = resolvedTheme }, [resolvedTheme])

  // 몰입형: 컨테이너 실측 크기
  const measureRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ w: widthProp, h: heightProp })
  useEffect(() => {
    if (!fillContainer) {
      setViewport({ w: widthProp, h: heightProp })
      return
    }
    const el = measureRef.current
    if (!el) return
    const apply = () => {
      const r = el.getBoundingClientRect()
      if (r.width > 40 && r.height > 40) {
        setViewport({ w: Math.round(r.width), h: Math.round(r.height) })
      }
    }
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fillContainer, widthProp, heightProp])

  const graphWidth = fillContainer ? viewport.w : widthProp
  const graphHeight = fillContainer ? viewport.h : heightProp

  const [yearFilter, setYearFilter] = useState<number | null>(null)
  const [tooltip, setTooltip] = useState<{ node: SimNode; x: number; y: number } | null>(null)
  const [pathStart, setPathStart] = useState<string | null>(null)
  const [highlightPath, setHighlightPath] = useState<Set<string>>(new Set())
  const [highlightPathEdges, setHighlightPathEdges] = useState<Set<string>>(new Set())
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; node: SimNode } | null>(null)
  const [hoveredEdge, setHoveredEdge] = useState<{ rel: string; weight: number; x: number; y: number } | null>(null)
  const [legendOpen, setLegendOpen] = useState(false)
  const pinnedNodesRef = useRef<Set<string>>(new Set())
  // 축약 뷰 — 기본은 자동 전개(그래프 전체 가시성 우선), 사용자 조작 후 수동 모드
  const [expandedSiguns, setExpandedSiguns] = useState<Set<string>>(new Set())
  const [expandManual, setExpandManual] = useState(false)
  // 에고 네트워크 모드 — 선택 노드 + N-hop만 표시
  const [egoNodeId, setEgoNodeId] = useState<string | null>(null)
  const [egoHops, setEgoHops] = useState(2)

  const allYears = useMemo(
    () =>
      Array.from(
        new Set(nodes.map(n => extractYear(n.props)).filter((y): y is number => y != null))
      ).sort((a, b) => a - b),
    [nodes]
  )

  const displayNodes = useMemo(() => {
    if (yearFilter === null) return nodes
    return nodes.filter(n => {
      const y = extractYear(n.props)
      return y === null || y === yearFilter
    })
  }, [nodes, yearFilter])

  const displayNodeIds = useMemo(() => new Set(displayNodes.map(n => n.obj_id)), [displayNodes])

  const displayEdges = useMemo(
    () => edges.filter(e => displayNodeIds.has(e.src) && displayNodeIds.has(e.dst)),
    [edges, displayNodeIds]
  )

  const allSigunIds = useMemo(
    () => displayNodes.filter(n => n.obj_type === '시군').map(n => n.obj_id),
    [displayNodes]
  )

  // 자동 전개: 200노드 이하면 전체 시군 전개, 초과 시 연결 많은 상위 시군 8개
  useEffect(() => {
    if (expandManual || allSigunIds.length === 0) return
    if (displayNodes.length <= 200) {
      setExpandedSiguns(new Set(allSigunIds))
      return
    }
    const deg = new Map<string, number>()
    displayEdges.forEach(e => {
      deg.set(e.src, (deg.get(e.src) ?? 0) + 1)
      deg.set(e.dst, (deg.get(e.dst) ?? 0) + 1)
    })
    const top = [...allSigunIds]
      .sort((a, b) => (deg.get(b) ?? 0) - (deg.get(a) ?? 0))
      .slice(0, 8)
    setExpandedSiguns(new Set(top))
  }, [allSigunIds, displayNodes.length, displayEdges, expandManual])

  // ── 축약 뷰: 미확장 시군은 메타노드로 접힘 ───────────────────────────────────
  const { nodes: collapsedNodes, edges: collapsedEdges } = useMemo(
    () => buildCollapsedView(displayNodes, displayEdges, expandedSiguns),
    [displayNodes, displayEdges, expandedSiguns]
  )

  // ── 에고 네트워크 모드: 선택 노드 + N-hop만 노출 (축약 상태 무시하고 실제 구조로 전개) ──
  const { nodes: viewNodes, edges: viewEdges } = useMemo(() => {
    if (!egoNodeId) return { nodes: collapsedNodes, edges: collapsedEdges }
    const hops = bfsHopsFrom(egoNodeId, displayEdges, egoHops)
    if (!hops.has(egoNodeId)) return { nodes: collapsedNodes, edges: collapsedEdges }
    const keepIds = new Set(hops.keys())
    const egoNodes = displayNodes.filter(n => keepIds.has(n.obj_id))
    const egoEdges = displayEdges.filter(e => keepIds.has(e.src) && keepIds.has(e.dst))
    return { nodes: egoNodes, edges: egoEdges }
  }, [egoNodeId, egoHops, collapsedNodes, collapsedEdges, displayNodes, displayEdges])

  // ── 검색으로 선택된 노드가 미확장 시군에 숨어 있으면 자동 전개 (fly-to 대상 확보) ──
  useEffect(() => {
    if (!selectedId) return
    if (viewNodes.some(n => n.obj_id === selectedId)) return
    const target = displayNodes.find(n => n.obj_id === selectedId)
    if (!target || target.obj_type === '시군') return
    const parent = findParentSigun(selectedId, displayEdges)
    if (parent && !expandedSiguns.has(parent)) {
      setExpandManual(true)
      setExpandedSiguns(prev => new Set(prev).add(parent))
    }
  }, [selectedId, viewNodes, displayNodes, displayEdges, expandedSiguns])

  // ── Graph state (non-SVG parts only) ────────────────────────────────────────
  const state = useGraphState({
    nodes: viewNodes,
    edges: viewEdges,
    width: graphWidth,
    height: graphHeight,
    selectedId,
    onSelect,
    onDoubleClick,
    relationFilter,
    layout: layoutProp,
    onLayoutChange,
    analysisResult,
  })

  const {
    wrapRef,
    simRef,
    lastMinimapUpdateRef,
    selected,
    setSelected,
    setHovered,
    activeRels,
    paused,
    showNodeLabels,
    showRelLabels,
    zoomScale,
    setZoomScale,
    layout,
    setWorkerLoading,
    setNodePositions,
    degrees,
    NODE_COLORS,
    EDGE_COLORS,
    encoding,
    neighborMap,
    resetLayout,
    toggleRel,
    togglePhysics,
    toggleFullscreen,
    handleLayoutChange,
    runWorkerLayout,
    onSelect: onSelectProp,
    width,
    height,
    relTypes,
    fullscreen,
    exporting,
    setShowNodeLabels,
    setShowRelLabels,
  } = state

  // geo 레이아웃 선택 = 지도 오버레이 표시 (좌표 보유 노드가 있을 때만)
  const geoNodeCount = useMemo(
    () => viewNodes.reduce((acc, n) => acc + (extractGeoCoord(n.props) !== null ? 1 : 0), 0),
    [viewNodes]
  )
  const showMap = layout === 'geo' && geoNodeCount > 0

  // 허브 노드 판정 임계값 — 평균 차수 초과 시 허브 색상 적용
  const hubDegreeThreshold = useMemo(() => {
    if (degrees.size === 0) return Infinity
    const total = Array.from(degrees.values()).reduce((s, d) => s + d, 0)
    return total / degrees.size
  }, [degrees])

  // ── Canvas-specific refs ────────────────────────────────────────────────────
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const transformRef = useRef<{ k: number; x: number; y: number }>({ k: 1, x: 0, y: 0 })
  const zoomBehaviorRef = useRef<ZoomBehavior<HTMLCanvasElement, unknown> | null>(null)
  const nodesRef = useRef<SimNode[]>([])
  const linksRef = useRef<SimLink[]>([])
  const rafRef = useRef<number>(0)
  const frameRef = useRef<number>(0)
  const anomalySetRef = useRef<Set<string>>(new Set())
  const communityMapRef = useRef<Map<string, number>>(new Map())
  // parallel edge set: canonical key "minId|maxId" → true if both directions exist
  const parallelEdgeSetRef = useRef<Set<string>>(new Set())
  // per-node status cache — recomputed when nodes change, not every frame
  const nodeStatusCacheRef = useRef<Map<string, 'error' | 'stale' | 'building' | 'ok'>>(new Map())
  // directed edge set for parallel-edge detection — recomputed when links change, not every frame
  const edgeDirSetRef = useRef<Set<string>>(new Set())
  // offscreen canvas for dot-grid pattern tile (size-invariant, redrawn only on DPR change)
  const dotGridPatternRef = useRef<CanvasPattern | null>(null)
  const dotGridDprRef = useRef<number>(0)

  // ── Export PNG (canvas native) ───────────────────────────────────────────────
  const exportPng = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const url = canvas.toDataURL('image/png')
    const a = document.createElement('a')
    a.href = url
    a.download = `eum-ontology-${new Date().toISOString().slice(0, 10)}.png`
    a.click()
  }, [])

  // ── Schedule a rAF draw ──────────────────────────────────────────────────────
  function scheduleFrame() {
    cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(drawFrame)
  }

  // ── Hit testing 공간 인덱스 (노드 이동 시에만 재구축) ─────────────────────────
  const nodeQtRef = useRef<Quadtree<SimNode> | null>(null)
  const edgeQtRef = useRef<Quadtree<EdgeSample> | null>(null)
  const hitDirtyRef = useRef(true)
  // 이번 rebuild에서 실제로 사용된 엣지 표본 간격의 최댓값 (steps가 MAX_EDGE_SAMPLES에
  // 막혀 EDGE_SAMPLE_STEP보다 커질 수 있으므로, getEdgeAt 탐색 반경 계산에 반드시 반영)
  const maxSampleSpacingRef = useRef(EDGE_SAMPLE_STEP)

  function rebuildHitIndex() {
    nodeQtRef.current = quadtree<SimNode>()
      .x(n => n.x ?? 0)
      .y(n => n.y ?? 0)
      .addAll(nodesRef.current)

    const samples: EdgeSample[] = []
    let maxSpacing = EDGE_SAMPLE_STEP
    linksRef.current.forEach((l, i) => {
      const s = l.source as SimNode
      const t = l.target as SimNode
      const sx = s.x ?? 0, sy = s.y ?? 0, tx = t.x ?? 0, ty = t.y ?? 0
      const len = Math.hypot(tx - sx, ty - sy)
      const steps = Math.min(MAX_EDGE_SAMPLES, Math.max(1, Math.ceil(len / EDGE_SAMPLE_STEP)))
      const actualSpacing = steps > 0 ? len / steps : 0
      if (actualSpacing > maxSpacing) maxSpacing = actualSpacing
      for (let k = 0; k <= steps; k++) {
        const r = k / steps
        samples.push({ x: sx + (tx - sx) * r, y: sy + (ty - sy) * r, linkIndex: i })
      }
    })
    edgeQtRef.current = quadtree<EdgeSample>().x(p => p.x).y(p => p.y).addAll(samples)
    maxSampleSpacingRef.current = maxSpacing
    hitDirtyRef.current = false
  }

  // ── Hit testing ──────────────────────────────────────────────────────────────
  function getNodeAt(ex: number, ey: number): SimNode | null {
    const { k, x, y } = transformRef.current
    const wx = (ex - x) / k
    const wy = (ey - y) / k
    if (hitDirtyRef.current || !nodeQtRef.current) rebuildHitIndex()
    // 최대 노드 반경(시군 16 + degree 보정 6) + 히트 여유 4 이상을 커버하는 탐색 반경
    const found = nodeQtRef.current!.find(wx, wy, 30)
    if (!found) return null
    const dx = (found.x ?? 0) - wx
    const dy = (found.y ?? 0) - wy
    const r = baseNodeRadius(found) + 4
    return dx * dx + dy * dy <= r * r ? found : null
  }

  function getEdgeAt(ex: number, ey: number): { rel: string; weight: number } | null {
    const { k, x, y } = transformRef.current
    const wx = (ex - x) / k
    const wy = (ey - y) / k
    if (hitDirtyRef.current || !edgeQtRef.current) rebuildHitIndex()
    const threshold = 8 / k
    const sample = edgeQtRef.current!.find(wx, wy, threshold + maxSampleSpacingRef.current / 2)
    if (!sample) return null
    const l = linksRef.current[sample.linkIndex]
    if (!l) return null
    // 점-선분 정확 거리 재검증 (기존 공식 그대로)
    const src = l.source as SimNode
    const tgt = l.target as SimNode
    const sx = src.x ?? 0; const sy = src.y ?? 0
    const tx2 = tgt.x ?? 0; const ty2 = tgt.y ?? 0
    const dx = tx2 - sx; const dy = ty2 - sy
    const len2 = dx * dx + dy * dy
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((wx - sx) * dx + (wy - sy) * dy) / len2))
    const px = sx + t * dx; const py = sy + t * dy
    if (Math.hypot(wx - px, wy - py) >= threshold) return null
    return { rel: l.rel, weight: l.weight ?? 1 }
  }

  // ── Main draw function ───────────────────────────────────────────────────────
  function drawFrame() {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    const cssW = canvas.clientWidth || width
    const cssH = canvas.clientHeight || height
    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr
      canvas.height = cssH * dpr
    }
    ctx.save()
    ctx.scale(dpr, dpr)
    const isDark = themeRef.current === 'dark'
    const { k, x, y } = transformRef.current

    // 1. Background (radial vignette + soft grid)
    drawCanvasBackground(ctx, cssW, cssH, k, x, y, dotGridPatternRef, dotGridDprRef, isDark)

    ctx.save()
    ctx.translate(x, y)
    ctx.scale(k, k)

    const simNodes = nodesRef.current
    const simLinks = linksRef.current
    const focusId = state.hovered?.obj_id ?? selected?.obj_id ?? null
    const focusNeighbors = focusId ? neighborMap.get(focusId) : null
    const edgeDirSet = edgeDirSetRef.current
    const frame = frameRef.current
    const pulse = 0.5 + 0.5 * Math.sin(frame * 0.08)

    // ── 2. Community halos (filled soft discs) ───────────────────────────────
    if (communityMapRef.current.size > 0 && k > 0.15) {
      const communityGroups = new Map<number, SimNode[]>()
      simNodes.forEach(n => {
        const cid = communityMapRef.current.get(n.obj_id)
        if (cid !== undefined) {
          if (!communityGroups.has(cid)) communityGroups.set(cid, [])
          communityGroups.get(cid)!.push(n)
        }
      })
      communityGroups.forEach((members, cid) => {
        if (members.length === 0) return
        const cx = members.reduce((s, n) => s + (n.x ?? 0), 0) / members.length
        const cy = members.reduce((s, n) => s + (n.y ?? 0), 0) / members.length
        const maxR =
          Math.max(...members.map(n => Math.hypot((n.x ?? 0) - cx, (n.y ?? 0) - cy))) +
          baseNodeRadius(members[0]) +
          28
        const fill = COMMUNITY_PALETTE[cid % COMMUNITY_PALETTE.length]
        ctx.beginPath()
        ctx.arc(cx, cy, Math.max(maxR, 36), 0, Math.PI * 2)
        ctx.fillStyle = fill
        ctx.fill()
        ctx.strokeStyle = fill.replace(/[\d.]+\)$/, '0.45)')
        ctx.lineWidth = 1.5
        ctx.stroke()
      })
    }

    // ── 3. Geo grid ──────────────────────────────────────────────────────────
    if ((layout as string) === 'geo') {
      const { lines, labels } = buildGeoGrid(width, height)
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)'
      ctx.lineWidth = 1
      lines.forEach(l => {
        ctx.beginPath()
        ctx.moveTo(l.x1, l.y1)
        ctx.lineTo(l.x2, l.y2)
        ctx.stroke()
      })
      ctx.fillStyle = isDark ? 'rgba(226,232,240,0.45)' : 'rgba(51,65,85,0.55)'
      ctx.font = '600 10px Pretendard, system-ui, sans-serif'
      ctx.textAlign = 'right'
      labels.forEach(l => ctx.fillText(l.text, l.x, l.y))
    }

    // ── 4. Edges (관계 타입별 색) ─────────────────────────────────────────────
    const baseOpacity = linkBaseOpacity(k)

    // 반투명 엣지 먼저 → 포커스 엣지 위에
    const sortedLinks = simLinks.map((l, i) => ({ l, i })).sort((a, b) => {
      const aFocus = focusId && (
        (a.l.source as SimNode).obj_id === focusId || (a.l.target as SimNode).obj_id === focusId
      )
      const bFocus = focusId && (
        (b.l.source as SimNode).obj_id === focusId || (b.l.target as SimNode).obj_id === focusId
      )
      return (aFocus ? 1 : 0) - (bFocus ? 1 : 0)
    })

    sortedLinks.forEach(({ l }) => {
      const src = l.source as SimNode
      const tgt = l.target as SimNode
      const sx0 = src.x ?? 0
      const sy0 = src.y ?? 0
      const tx0 = tgt.x ?? 0
      const ty0 = tgt.y ?? 0

      const sid = src.obj_id
      const tid = tgt.obj_id
      const hasReverse = edgeDirSet.has(`${tid}|${sid}`)
      const isFocusEdge = !!(focusId && (sid === focusId || tid === focusId))
      const edgeKey = `${sid}|${tid}`
      const isPathEdge = highlightPathEdges.size > 0 && highlightPathEdges.has(edgeKey)

      const srcR = baseNodeRadius(src)
      const tgtR = baseNodeRadius(tgt)
      const { x1, y1, x2, y2 } = edgeEndpoints(sx0, sy0, tx0, ty0, srcR, tgtR)

      const relColor = EDGE_COLORS[l.rel] ?? DEFAULT_EDGE_COLOR
      let edgeOpacity = baseOpacity
      if (focusId) {
        edgeOpacity = isFocusEdge ? 0.95 : Math.max(0.08, baseOpacity * 0.22)
      }

      let stroke = relColor
      let lineW = Math.max(1.1, Math.sqrt(l.weight ?? 1) * 1.35)

      if (highlightPathEdges.size > 0 && !isPathEdge) {
        stroke = DEFAULT_EDGE_COLOR
        edgeOpacity = 0.08
        lineW = Math.max(1, Math.sqrt(l.weight ?? 1))
      } else if (isPathEdge) {
        stroke = ACCENT_COLOR
        edgeOpacity = 1
        lineW = 3.2
      } else if (isFocusEdge) {
        lineW += 1.4
      }

      ctx.globalAlpha = edgeOpacity
      ctx.strokeStyle = stroke
      ctx.fillStyle = stroke
      ctx.lineWidth = lineW
      ctx.lineCap = 'round'
      // 포커스 엣지에 은은한 글로우
      if (isFocusEdge || isPathEdge) {
        ctx.save()
        ctx.shadowColor = hexToRgba(stroke, 0.55)
        ctx.shadowBlur = 8
        const curvature = hasReverse ? 0.2 : 0.1
        const side = hasReverse ? 1 : 0
        drawEdge(ctx, x1, y1, x2, y2, curvature, side, k, true)
        ctx.restore()
      } else {
        const curvature = hasReverse ? 0.2 : 0.1
        const side = hasReverse ? 1 : 0
        drawEdge(ctx, x1, y1, x2, y2, curvature, side, k, k > 0.7)
      }
    })
    ctx.globalAlpha = 1
    ctx.lineCap = 'butt'
    ctx.shadowBlur = 0

    // ── 5. Edge labels ───────────────────────────────────────────────────────
    if (k > 0.55) {
      simLinks.forEach(l => {
        const src = l.source as SimNode
        const tgt = l.target as SimNode
        const sid = src.obj_id
        const tid = tgt.obj_id
        const opacity = linkLabelOpacity(
          { source: { obj_id: sid }, target: { obj_id: tid } },
          k,
          showRelLabels,
          focusId
        )
        if (opacity <= 0) return
        const mx = ((src.x ?? 0) + (tgt.x ?? 0)) / 2
        const my = ((src.y ?? 0) + (tgt.y ?? 0)) / 2 - 6
        const relColor = EDGE_COLORS[l.rel] ?? DEFAULT_EDGE_COLOR
        ctx.globalAlpha = opacity
        ctx.font = '600 10px Pretendard, system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        const tw = ctx.measureText(l.rel).width + 10
        ctx.fillStyle = isDark ? 'rgba(15,23,42,0.78)' : 'rgba(255,255,255,0.92)'
        ctx.beginPath()
        ctx.roundRect(mx - tw / 2, my - 8, tw, 16, 4)
        ctx.fill()
        ctx.strokeStyle = hexToRgba(relColor, 0.45)
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.fillStyle = isDark ? '#F1F5F9' : '#1E293B'
        ctx.fillText(l.rel, mx, my + 0.5)
      })
      ctx.globalAlpha = 1
      ctx.textBaseline = 'alphabetic'
    }

    // ── 6. Nodes (그라데이션 + 선택 링) ─────────────────────────────────────
    // 허브/선택 노드를 나중에 그려 가시성 확보
    const orderedNodes = [...simNodes].sort((a, b) => {
      const aPri = (a.obj_id === focusId ? 3 : 0) + (a.obj_type === '시군' ? 1 : 0)
      const bPri = (b.obj_id === focusId ? 3 : 0) + (b.obj_type === '시군' ? 1 : 0)
      return aPri - bPri
    })

    orderedNodes.forEach(n => {
      const nx = n.x ?? 0
      const ny = n.y ?? 0
      const memberCount = n.obj_type === '시군' ? parseCollapsedMemberCount(n.props ?? '') : 0
      const baseR = encoding?.nodeRadii.get(n.obj_id) ?? baseNodeRadius(n)
      const r = memberCount > 0 ? baseR + Math.min(Math.sqrt(memberCount) * 2.4, 20) : baseR
      const isAnomaly = anomalySetRef.current.has(n.obj_id)
      const isFocus = n.obj_id === focusId
      const isSelected = selected?.obj_id === n.obj_id
      const isNeighbor = focusNeighbors?.has(n.obj_id) ?? false
      const isHub = (degrees.get(n.obj_id) ?? 0) > hubDegreeThreshold || n.obj_type === '시군'
      const isPathNode = highlightPath.size > 0 && highlightPath.has(n.obj_id)

      // 타입 색을 기본으로 유지 — 포커스/이웃은 링·밝기로 강조 (색 덮어쓰기 최소화)
      const typeColor = NODE_COLORS[n.obj_type] ?? (isHub ? HUB_NODE_COLOR : NORMAL_NODE_COLOR)
      let color = encoding?.nodeColors.get(n.obj_id) ?? typeColor
      if (isPathNode) color = ACCENT_COLOR
      if (isFocus || isSelected) color = lightenHex(typeColor, 0.08)

      let nodeOpacity = 1
      if (focusId && !isFocus && !isNeighbor) nodeOpacity = 0.18
      if (highlightPath.size > 0 && !isPathNode) nodeOpacity = Math.min(nodeOpacity, 0.18)

      ctx.globalAlpha = nodeOpacity

      // 선택/포커스 펄스 링
      if (isSelected || isFocus) {
        ctx.save()
        const ringR = r + 5 + pulse * 3
        ctx.beginPath()
        ctx.arc(nx, ny, ringR, 0, Math.PI * 2)
        ctx.strokeStyle = hexToRgba(ACCENT_COLOR, 0.35 + pulse * 0.25)
        ctx.lineWidth = 2.5
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(nx, ny, r + 3, 0, Math.PI * 2)
        ctx.strokeStyle = ACCENT_COLOR
        ctx.lineWidth = 2
        ctx.stroke()
        ctx.restore()
      }

      // Anomaly outline
      if (isAnomaly) {
        ctx.save()
        ctx.setLineDash([3, 2])
        ctx.beginPath()
        ctx.arc(nx, ny, r + 5, 0, Math.PI * 2)
        ctx.strokeStyle = '#EF4444'
        ctx.lineWidth = 1.75
        ctx.stroke()
        ctx.setLineDash([])
        ctx.restore()
      }

      // Status ring — error
      const nodeStatus = nodeStatusCacheRef.current.get(n.obj_id) ?? 'ok'
      if (nodeStatus === 'error') {
        ctx.save()
        ctx.strokeStyle = '#EF4444'
        ctx.lineWidth = 2.5
        ctx.globalAlpha = nodeOpacity
        ctx.beginPath()
        ctx.arc(nx, ny, r + 6, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = '#EF4444'
        ctx.beginPath()
        ctx.arc(nx + r * 0.72, ny - r * 0.72, 5.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.font = 'bold 7px system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('!', nx + r * 0.72, ny - r * 0.72)
        ctx.textBaseline = 'alphabetic'
        ctx.restore()
      } else if (nodeStatus === 'building') {
        // 수집중 — 회전 점선 링
        ctx.save()
        ctx.setLineDash([4, 3])
        ctx.lineDashOffset = -frame * 0.4
        ctx.strokeStyle = '#3B82F6'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(nx, ny, r + 5, 0, Math.PI * 2)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.restore()
      }

      // Collapsed 시군 composition ring
      if (memberCount > 0) {
        const breakdown = parseCollapsedBreakdown(n.props ?? '')
        if (breakdown.length > 0) {
          ctx.save()
          ctx.globalAlpha = nodeOpacity
          const ringR = r + 5
          const gap = 0.04
          let angle = -Math.PI / 2
          breakdown.forEach(({ type, count }) => {
            const span = (count / memberCount) * (Math.PI * 2) - gap
            if (span <= 0) return
            ctx.beginPath()
            ctx.arc(nx, ny, ringR, angle, angle + span)
            ctx.strokeStyle = NODE_COLORS[type] ?? HUB_NODE_COLOR
            ctx.lineWidth = 3.5
            ctx.lineCap = 'butt'
            ctx.stroke()
            angle += span + gap
          })
          ctx.restore()
        }

        ctx.save()
        ctx.globalAlpha = nodeOpacity
        ctx.fillStyle = ACCENT_COLOR
        ctx.beginPath()
        ctx.arc(nx + r * 0.72, ny + r * 0.72, 8, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = isDark ? 'rgba(15,23,42,0.6)' : 'rgba(255,255,255,0.9)'
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.fillStyle = '#fff'
        ctx.font = 'bold 8px Pretendard, system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(String(memberCount), nx + r * 0.72, ny + r * 0.72 + 0.5)
        ctx.textBaseline = 'alphabetic'
        ctx.restore()
      }

      // Main disc with gradient + highlight
      drawNodeDisc(ctx, nx, ny, r, color, isDark, isFocus || isSelected, isHub)

      const sw = lodStrokeWidth(k, isFocus || isSelected)
      if (sw > 0) {
        ctx.beginPath()
        ctx.arc(nx, ny, r, 0, Math.PI * 2)
        ctx.strokeStyle = isAnomaly
          ? '#EF4444'
          : encoding?.nodeStrokes.get(n.obj_id)
            ?? (isDark ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.95)')
        ctx.lineWidth = isAnomaly ? 2.2 : sw
        ctx.stroke()
      }

      // 시군 허브 내부 점 마커
      if (n.obj_type === '시군' && r >= 12) {
        ctx.beginPath()
        ctx.arc(nx, ny, Math.max(2.2, r * 0.18), 0, Math.PI * 2)
        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.95)'
        ctx.fill()
      }

      // Node label
      const labelOpacity = nodeLabelOpacity(n, k, showNodeLabels, focusId, focusNeighbors)
      if (labelOpacity > 0) {
        const maxLen = n.obj_type === '시군' ? 12 : 11
        const labelText = n.label.length > maxLen ? `${n.label.slice(0, maxLen)}…` : n.label
        const fontSize = n.obj_type === '시군' ? 11 : 9.5
        ctx.font = `600 ${fontSize}px Pretendard, system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        const metrics = ctx.measureText(labelText)
        const tw = metrics.width + 12
        const th = fontSize + 8
        const lx = nx - tw / 2
        const ly = ny + r + 6

        ctx.globalAlpha = nodeOpacity * labelOpacity
        // 라벨 배경
        ctx.fillStyle = isDark ? 'rgba(15,23,42,0.82)' : 'rgba(255,255,255,0.94)'
        ctx.beginPath()
        ctx.roundRect(lx, ly, tw, th, 5)
        ctx.fill()
        // 타입 색 좌측 액센트 바
        ctx.fillStyle = typeColor
        ctx.beginPath()
        ctx.roundRect(lx, ly + 2, 3, th - 4, 1.5)
        ctx.fill()
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.25)' : 'rgba(15,23,42,0.08)'
        ctx.lineWidth = 0.75
        ctx.beginPath()
        ctx.roundRect(lx, ly, tw, th, 5)
        ctx.stroke()
        ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A'
        ctx.fillText(labelText, nx + 1, ly + th / 2 + 0.5)
      }

      ctx.globalAlpha = 1
      ctx.textBaseline = 'alphabetic'
    })

    ctx.restore()
    ctx.restore()

    frameRef.current++

    // 선택/수집중 애니메이션 재스케줄
    const needsAnim =
      !!selected ||
      nodesRef.current.some(n => nodeStatusCacheRef.current.get(n.obj_id) === 'building')
    if (needsAnim) {
      rafRef.current = requestAnimationFrame(drawFrame)
    }
  }

  // ── Zoom controls (canvas-native) ────────────────────────────────────────────
  const resetZoom = useCallback(() => {
    const canvas = canvasRef.current
    const zb = zoomBehaviorRef.current
    if (!canvas || !zb) return
    select(canvas).transition().duration(500).call(zb.transform as any, zoomIdentity)
  }, [])

  const zoomBy = useCallback((factor: number) => {
    const canvas = canvasRef.current
    const zb = zoomBehaviorRef.current
    if (!canvas || !zb) return
    select(canvas).transition().duration(250).call(zb.scaleBy as any, factor)
  }, [])

  const fitToBounds = useCallback(() => {
    const canvas = canvasRef.current
    const zb = zoomBehaviorRef.current
    const simNodes = nodesRef.current
    if (!canvas || !zb || simNodes.length === 0) return
    const xs = simNodes.map(n => n.x ?? 0)
    const ys = simNodes.map(n => n.y ?? 0)
    const [minX, maxX] = [Math.min(...xs), Math.max(...xs)]
    const [minY, maxY] = [Math.min(...ys), Math.max(...ys)]
    const bw = maxX - minX || 1
    const bh = maxY - minY || 1
    const scale = Math.min((width - 80) / bw, (height - 80) / bh, 2)
    const transform = zoomIdentity
      .translate(width / 2, height / 2)
      .scale(scale)
      .translate(-(minX + bw / 2), -(minY + bh / 2))
    select(canvas).transition().duration(600).call(zb.transform as any, transform)
  }, [width, height])

  const focusNode = useCallback(
    (nodeId: string) => {
      const canvas = canvasRef.current
      const zb = zoomBehaviorRef.current
      const target = nodesRef.current.find(n => n.obj_id === nodeId)
      if (!canvas || !zb || !target || target.x == null || target.y == null) return
      const scale = 1.4
      const transform = zoomIdentity
        .translate(width / 2, height / 2)
        .scale(scale)
        .translate(-target.x, -target.y)
      select(canvas).transition().duration(600).call(zb.transform as any, transform)
    },
    [width, height]
  )

  // Focus when selection changes
  useEffect(() => {
    if (selected) focusNode(selected.obj_id)
  }, [selected, focusNode])

  // Keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      setContextMenu(null)
      setPathStart(null)
      setHighlightPath(new Set())
      setHighlightPathEdges(new Set())
      setSelected(null)
      onSelectProp?.(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onSelectProp, setSelected])

  // Redraw on highlight/state changes
  useEffect(() => {
    scheduleFrame()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.hovered,
    selected,
    showNodeLabels,
    showRelLabels,
    zoomScale,
    neighborMap,
    encoding,
    NODE_COLORS,
    EDGE_COLORS,
    layout,
  ])

  // Redraw on theme change — also invalidate dot-grid pattern cache
  useEffect(() => {
    dotGridPatternRef.current = null
    scheduleFrame()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedTheme])

  // ── applyLayout (pure position mutation, unchanged logic) ────────────────────
  function applyLayout(
    simNodes: SimNode[],
    _simLinks: SimLink[],
    effectiveLayout: GraphLayoutType,
    workerPositions?: Map<string, { obj_id: string; x: number; y: number; vx?: number; vy?: number }>
  ) {
    hitDirtyRef.current = true // 좌표가 확정되므로 히트테스트 공간 인덱스 무효화
    const nodeMap = new Map(simNodes.map(n => [n.obj_id, n]))

    if (effectiveLayout === 'force') {
      if (workerPositions && workerPositions.size > 0) {
        simNodes.forEach(n => {
          const p = workerPositions.get(n.obj_id)
          if (p) {
            n.x = p.x
            n.y = p.y
            n.vx = p.vx ?? 0
            n.vy = p.vy ?? 0
          }
        })
      }
      return
    }

    if (effectiveLayout === 'hierarchical') {
      const rootId = findRootNodeId(simNodes, edges)
      const treeData = buildHierarchy(simNodes, edges, rootId)
      const root = hierarchy(treeData as any)
      const treeLayout = tree().size([width - 120, height - 120]) as any
      treeLayout(root)
      root.each((d: any) => {
        const n = nodeMap.get(d.data.id)
        if (n) { n.x = (d.x ?? 0) + 60; n.y = (d.y ?? 0) + 60 }
      })
      return
    }

    if (effectiveLayout === 'geo') {
      const coords = simNodes
        .map(n => ({ n, coord: extractGeoCoord(n.props) }))
        .filter(x => x.coord)
      if (coords.length > 0) {
        const lngs = coords.map(c => c.coord!.lng)
        const lats = coords.map(c => c.coord!.lat)
        const [minLng, maxLng] = extent(lngs) as [number, number]
        const [minLat, maxLat] = extent(lats) as [number, number]
        const xScale = scaleLinear().domain([minLng, maxLng]).range([80, width - 80])
        const yScale = scaleLinear().domain([minLat, maxLat]).range([height - 80, 80])
        coords.forEach(({ n, coord }) => {
          const target = nodeMap.get(n.obj_id)
          if (target && coord) {
            target.x = xScale(coord.lng)
            target.y = yScale(coord.lat)
          }
        })
      }
      return
    }
  }

  // ── Main effect: setup simulation + canvas events ────────────────────────────
  useEffect(() => {
    if (!canvasRef.current || viewNodes.length === 0) return
    let cancelled = false

    async function init() {
      simRef.current?.stop()

      const canvas = canvasRef.current!

      // Build sim data
      const simNodes: SimNode[] = viewNodes.map(n => ({
        ...n,
        degree: degrees.get(n.obj_id) ?? 0,
      }))
      const nodeMap = new Map(simNodes.map(n => [n.obj_id, n]))

      const simLinks: SimLink[] = viewEdges
        .filter(e => activeRels.has(e.rel) && nodeMap.has(e.src) && nodeMap.has(e.dst))
        .map(e => ({ source: e.src, target: e.dst, rel: e.rel, weight: e.weight }))

      nodesRef.current = simNodes
      linksRef.current = simLinks

      // Populate per-node status cache (avoids repeated string parsing in drawFrame)
      const statusCache = new Map<string, 'error' | 'stale' | 'building' | 'ok'>()
      simNodes.forEach(n => statusCache.set(n.obj_id, parseNodeStatus(n.props ?? '')))
      nodeStatusCacheRef.current = statusCache

      // Populate directed-edge set for parallel-edge detection (avoids per-frame Set rebuild)
      const dirSet = new Set<string>()
      simLinks.forEach(l => {
        const s = (l.source as SimNode).obj_id ?? String(l.source)
        const t = (l.target as SimNode).obj_id ?? String(l.target)
        dirSet.add(`${s}|${t}`)
      })
      edgeDirSetRef.current = dirSet

      // Analysis overlays
      anomalySetRef.current = new Set<string>(
        analysisResult?.type === 'anomaly'
          ? analysisResult.results.map(r => r.obj_id)
          : []
      )
      communityMapRef.current = new Map<string, number>(
        analysisResult?.type === 'community'
          ? analysisResult.communities.flatMap(c =>
              c.nodes.map(n => [n.obj_id, c.communityId] as [string, number])
            )
          : []
      )

      // Parallel edge detection
      const edgePairSet = new Set<string>()
      viewEdges.forEach(e => {
        const key = [e.src, e.dst].sort().join('|')
        edgePairSet.add(key)
      })
      parallelEdgeSetRef.current = edgePairSet

      let effectiveLayout = layout
      if (layout === 'geo' && !supportsLayout(layout, viewNodes)) {
        console.warn('[OntologyGraph] geo 레이아웃 미지원 데이터 - force로 대체')
        effectiveLayout = 'force'
      }

      // Web Worker for large graphs
      let workerPositions:
        | Map<string, { obj_id: string; x: number; y: number; vx?: number; vy?: number }>
        | undefined
      if (effectiveLayout === 'force' && simNodes.length > WORKER_THRESHOLD) {
        setWorkerLoading(true)
        try {
          workerPositions = await runWorkerLayout(simNodes, simLinks, effectiveLayout)
        } catch (e) {
          console.warn('[OntologyGraph] worker layout failed, falling back to main thread', e)
        } finally {
          setWorkerLoading(false)
        }
      }

      if (cancelled) return

      applyLayout(simNodes, simLinks, effectiveLayout, workerPositions)

      // ── D3 Zoom on canvas ───────────────────────────────────────────────────
      const zb = zoom<HTMLCanvasElement, unknown>()
        .scaleExtent([0.1, 4])
        .on('zoom', e => {
          const t: ZoomTransform = e.transform
          transformRef.current = { k: t.k, x: t.x, y: t.y }
          // Also sync to useGraphState.transformRef for MiniMap
          state.transformRef.current = t as unknown as typeof state.transformRef.current
          setZoomScale(t.k)
          scheduleFrame()
        })
      zoomBehaviorRef.current = zb
      select(canvas).call(zb)

      // ── D3 drag on canvas ───────────────────────────────────────────────────
      const dragBehavior = drag<HTMLCanvasElement, unknown>()
        .filter(event => {
          // Only drag if the pointer is on a node
          const rect = canvas.getBoundingClientRect()
          const node = getNodeAt(event.clientX - rect.left, event.clientY - rect.top)
          return node !== null
        })
        .on('start', event => {
          const rect = canvas.getBoundingClientRect()
          const node = getNodeAt(event.clientX - rect.left, event.clientY - rect.top)
          if (!node) return
          if (!event.active) simRef.current?.alphaTarget(0.3).restart()
          node.fx = node.x
          node.fy = node.y
          ;(event as any)._draggingNode = node
        })
        .on('drag', event => {
          const node: SimNode | undefined = (event as any)._draggingNode
          if (!node) return
          const { k, x, y } = transformRef.current
          node.fx = (event.x - x) / k
          node.fy = (event.y - y) / k
          hitDirtyRef.current = true // 물리 정지 상태 드래그도 히트테스트 인덱스 갱신
        })
        .on('end', event => {
          const node: SimNode | undefined = (event as any)._draggingNode
          if (!node) return
          if (!event.active) simRef.current?.alphaTarget(0)
          if (!pinnedNodesRef.current.has(node.obj_id)) {
            node.fx = null
            node.fy = null
          }
        })

      // Apply drag after zoom so drag can steal pointer events for nodes
      select(canvas).call(dragBehavior as any)

      // ── Canvas pointer events ───────────────────────────────────────────────
      function onMouseMove(e: MouseEvent) {
        const rect = canvas.getBoundingClientRect()
        const ex = e.clientX - rect.left
        const ey = e.clientY - rect.top
        const node = getNodeAt(ex, ey)
        if (node) {
          canvas.style.cursor = 'pointer'
          setHovered({ ...node })
          setTooltip({ node, x: ex + 14, y: ey - 14 })
          setHoveredEdge(null)
        } else {
          const edge = getEdgeAt(ex, ey)
          if (edge) {
            canvas.style.cursor = 'crosshair'
            setHoveredEdge({ ...edge, x: ex + 14, y: ey - 14 })
          } else {
            canvas.style.cursor = 'grab'
            setHoveredEdge(null)
          }
          setHovered(null)
          setTooltip(null)
        }
      }

      function onClick(e: MouseEvent) {
        setContextMenu(null)
        const rect = canvas.getBoundingClientRect()
        const node = getNodeAt(e.clientX - rect.left, e.clientY - rect.top)
        if (e.shiftKey && node) {
          if (!pathStart) {
            setPathStart(node.obj_id)
            setHighlightPath(new Set([node.obj_id]))
            setHighlightPathEdges(new Set())
          } else {
            const path = bfsPath(pathStart, node.obj_id, viewEdges)
            if (path) {
              setHighlightPath(new Set(path))
              const edgeKeys = new Set<string>()
              for (let i = 0; i < path.length - 1; i++) {
                edgeKeys.add(`${path[i]}|${path[i + 1]}`)
                edgeKeys.add(`${path[i + 1]}|${path[i]}`)
              }
              setHighlightPathEdges(edgeKeys)
            }
            setPathStart(null)
          }
          return
        }
        // Normal click — reset path
        setPathStart(null)
        setHighlightPath(new Set())
        setHighlightPathEdges(new Set())
        if (node) {
          setSelected({ ...node })
          onSelectProp?.({ ...node })
        } else {
          setSelected(null)
          onSelectProp?.(null)
        }
      }

      let lastClickTime = 0
      let lastClickNode: SimNode | null = null
      function onDblClick(e: MouseEvent) {
        const rect = canvas.getBoundingClientRect()
        const node = getNodeAt(e.clientX - rect.left, e.clientY - rect.top)
        if (!node) return
        if (node.obj_type === '시군') {
          setExpandManual(true)
          setExpandedSiguns(prev => {
            const next = new Set(prev)
            if (next.has(node.obj_id)) next.delete(node.obj_id)
            else next.add(node.obj_id)
            return next
          })
          return
        }
        onDoubleClick?.({ ...node })
      }

      function onMouseLeave() {
        setHovered(null)
        setTooltip(null)
        setHoveredEdge(null)
      }

      function onContextMenu(e: MouseEvent) {
        e.preventDefault()
        const rect = canvas.getBoundingClientRect()
        const node = getNodeAt(e.clientX - rect.left, e.clientY - rect.top)
        if (node) {
          setContextMenu({ x: e.clientX - rect.left, y: e.clientY - rect.top, node })
        } else {
          setContextMenu(null)
        }
      }

      canvas.addEventListener('mousemove', onMouseMove)
      canvas.addEventListener('click', onClick)
      canvas.addEventListener('dblclick', onDblClick)
      canvas.addEventListener('mouseleave', onMouseLeave)
      canvas.addEventListener('contextmenu', onContextMenu)

      // ── Force simulation ────────────────────────────────────────────────────
      const clusterCenters = computeClusterPositions(simNodes, edges, width, height, 100)
      const clusterForceX = forceX<SimNode>(d => {
        if (d.obj_type === '시군') return clusterCenters.get(d.obj_id)?.x ?? width / 2
        const parent =
          edges.find(e => e.dst === d.obj_id && e.src.startsWith('sigun:'))?.src ??
          edges.find(e => e.src === d.obj_id && e.dst.startsWith('sigun:'))?.dst
        return clusterCenters.get(parent ?? '')?.x ?? width / 2
      }).strength(0.12)
      const clusterForceY = forceY<SimNode>(d => {
        if (d.obj_type === '시군') return clusterCenters.get(d.obj_id)?.y ?? height / 2
        const parent =
          edges.find(e => e.dst === d.obj_id && e.src.startsWith('sigun:'))?.src ??
          edges.find(e => e.src === d.obj_id && e.dst.startsWith('sigun:'))?.dst
        return clusterCenters.get(parent ?? '')?.y ?? height / 2
      }).strength(0.12)

      const sim = forceSimulation<SimNode>(simNodes)

      if (effectiveLayout === 'force') {
        // 노드 수에 따라 링크 거리·척력 스케일 — 뭉침(hairball) 완화
        const nCount = Math.max(simNodes.length, 1)
        const linkDistance = Math.min(220, Math.max(55, 920 / Math.sqrt(nCount)))
        const charge = Math.min(-220, Math.max(-720, -38 * Math.sqrt(nCount)))
        sim
          .force(
            'link',
            forceLink<SimNode, SimLink>(simLinks)
              .id(d => d.obj_id)
              .distance(d => {
                const s = d.source as SimNode
                const t = d.target as SimNode
                const hubBoost = s.obj_type === '시군' || t.obj_type === '시군' ? 1.15 : 1
                return linkDistance * hubBoost
              })
              .strength(0.42)
          )
          .force(
            'charge',
            forceManyBody<SimNode>()
              .strength(d => (d.obj_type === '시군' ? charge * 1.35 : charge))
              .distanceMax(520)
          )
          .force('center', forceCenter(width / 2, height / 2).strength(0.025))
          .force('clusterX', clusterForceX)
          .force('clusterY', clusterForceY)
          .force(
            'collide',
            forceCollide<SimNode>(d => {
              const base = d.obj_type === '시군' ? 22 : 11
              return base + Math.min((d.degree ?? 0) * 0.55, 6) + 10
            }).iterations(4)
          )
          .alphaDecay(0.018)
          .velocityDecay(0.32)
        if (workerPositions && workerPositions.size > 0) {
          sim.alpha(0.28).restart()
        }
      } else {
        sim
          .force('center', forceCenter(width / 2, height / 2).strength(0.02))
          .force(
            'collide',
            forceCollide<SimNode>(d => {
              const base = d.obj_type === '시군' ? 20 : 10
              return base + Math.min((d.degree ?? 0) * 0.5, 5) + 4
            })
              .strength(0.45)
              .iterations(3)
          )
          .alphaDecay(0.03)
      }

      sim.on('tick', () => {
        hitDirtyRef.current = true // 노드 좌표가 갱신되므로 히트테스트 인덱스 무효화
        scheduleFrame()
        const now = performance.now()
        if (now - lastMinimapUpdateRef.current > 250) {
          lastMinimapUpdateRef.current = now
          setNodePositions(simNodes.map(n => ({ obj_id: n.obj_id, x: n.x ?? 0, y: n.y ?? 0 })))
        }
      })

      simRef.current = sim
      if (paused) sim.stop()

      sim.on('end', () => {
        fitToBounds()
        sim.on('end', null)
        setNodePositions(simNodes.map(n => ({ obj_id: n.obj_id, x: n.x ?? 0, y: n.y ?? 0 })))
      })

      scheduleFrame()

      return () => {
        canvas.removeEventListener('mousemove', onMouseMove)
        canvas.removeEventListener('click', onClick)
        canvas.removeEventListener('dblclick', onDblClick)
        canvas.removeEventListener('mouseleave', onMouseLeave)
        canvas.removeEventListener('contextmenu', onContextMenu)
        select(canvas).on('.zoom', null)
        select(canvas).on('.drag', null)
      }
    }

    let cleanup: (() => void) | undefined
    init().then(c => { if (c) cleanup = c })

    return () => {
      cancelled = true
      simRef.current?.stop()
      cancelAnimationFrame(rafRef.current)
      cleanup?.()
    }
    // paused intentionally excluded — handled by togglePhysics
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    viewNodes,
    viewEdges,
    width,
    height,
    activeRels,
    degrees,
    onSelectProp,
    onDoubleClick,
    layout,
    runWorkerLayout,
    setZoomScale,
    setNodePositions,
    setWorkerLoading,
    setHovered,
    setSelected,
    simRef,
    lastMinimapUpdateRef,
    encoding,
    analysisResult,
  ])

  const selectedProps = selected ? parseProps(selected.props) : {}

  const expandAll = () => {
    setExpandManual(true)
    setExpandedSiguns(new Set(allSigunIds))
    setEgoNodeId(null)
  }
  const collapseAll = () => {
    setExpandManual(true)
    setExpandedSiguns(new Set())
    setEgoNodeId(null)
  }

  return (
    <div className={fillContainer ? 'h-full flex flex-col' : 'space-y-3'}>
      <div className={fillContainer ? 'absolute top-3 left-1/2 -translate-x-1/2 z-30 max-w-[min(960px,94%)]' : ''}>
        <div className={fillContainer ? 'rounded-xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/80 dark:border-slate-700 shadow-lg px-2 py-1.5' : ''}>
          <GraphToolbar
            layout={layout}
            onLayoutChange={handleLayoutChange}
            paused={paused}
            onTogglePhysics={togglePhysics}
            onReheat={resetLayout}
            onFit={fitToBounds}
            onZoomIn={() => zoomBy(1.3)}
            onZoomOut={() => zoomBy(0.77)}
            onResetZoom={resetZoom}
            fullscreen={fullscreen}
            onToggleFullscreen={toggleFullscreen}
            exporting={exporting}
            onExportPng={exportPng}
            activeRels={activeRels}
            relTypes={relTypes}
            edgeColors={EDGE_COLORS}
            showNodeLabels={showNodeLabels}
            onToggleNodeLabels={() => setShowNodeLabels(p => !p)}
            showRelLabels={showRelLabels}
            onToggleRelLabels={() => setShowRelLabels(p => !p)}
            onToggleRel={toggleRel}
            nodes={displayNodes}
            years={allYears}
            yearFilter={yearFilter}
            onYearChange={setYearFilter}
          />
          {/* 전개/접기 퀵 액션 */}
          <div className="flex items-center gap-1.5 mt-1.5 px-1 pb-0.5">
            <button
              type="button"
              onClick={expandAll}
              className="text-[11px] px-2 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
            >
              전체 전개
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="text-[11px] px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50/80 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              시군만 보기
            </button>
            {egoNodeId && (
              <button
                type="button"
                onClick={() => setEgoNodeId(null)}
                className="text-[11px] px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40"
              >
                에고 모드 해제
              </button>
            )}
          </div>
        </div>
      </div>

      <div
        ref={node => {
          // wrapRef(useGraphState) + measureRef 동시 연결
          ;(wrapRef as React.MutableRefObject<HTMLDivElement | null>).current = node
          ;(measureRef as React.MutableRefObject<HTMLDivElement | null>).current = node
        }}
        className={`relative overflow-hidden ${
          fillContainer
            ? 'flex-1 min-h-0 h-full'
            : 'bg-slate-100 dark:bg-slate-950 rounded-2xl ring-1 ring-slate-200/80 dark:ring-slate-700/80 shadow-sm'
        }`}
        style={fillContainer || fullscreen ? { height: fullscreen ? '100vh' : '100%' } : { height }}
      >
        {/* Analysis overlay legend */}
        {encoding && encoding.legend.length > 0 && (
          <div className="absolute top-3 left-3 bg-slate-900/88 backdrop-blur-md text-white text-xs rounded-xl p-3 space-y-1.5 z-10 shadow-xl border border-white/10 max-w-[200px]">
            <div className="font-semibold text-slate-100 mb-1 tracking-tight">분석 오버레이</div>
            {encoding.legend.map((item, i) => (
              <div key={i} className="flex items-center gap-2">
                {item.type === 'node' ? (
                  <div className="w-3 h-3 rounded-full ring-2 ring-white/20 shadow-sm" style={{ backgroundColor: item.color }} />
                ) : (
                  <div className="w-6 h-1.5 rounded-full" style={{ backgroundColor: item.color }} />
                )}
                <span className="text-slate-100 truncate">{item.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* Legend — 접기/펼치기 + 스크롤 */}
        <div className="absolute top-3 right-3 z-10 max-w-[200px]">
          <button
            type="button"
            onClick={() => setLegendOpen(v => !v)}
            className="w-full flex items-center justify-between gap-2 bg-slate-900/88 backdrop-blur-md text-white text-xs rounded-xl px-3 py-2 shadow-xl border border-white/10 hover:bg-slate-800/95 transition-colors"
            aria-expanded={legendOpen}
          >
            <span className="font-semibold tracking-tight">범례</span>
            <span className="text-slate-400 text-[10px]">{legendOpen ? '접기' : '펼치기'}</span>
          </button>
          {legendOpen && (
            <div className="mt-1.5 bg-slate-900/88 backdrop-blur-md text-white text-xs rounded-xl p-3 space-y-2 shadow-xl border border-white/10 max-h-[min(420px,55vh)] overflow-y-auto">
              <div>
                <div className="font-semibold text-slate-200 mb-1.5 text-[10px] uppercase tracking-wider">노드 타입</div>
                <div className="space-y-1">
                  {Object.entries(NODE_COLORS).map(([type, c]) => (
                    <div key={type} className="flex items-center gap-2">
                      <div
                        className="w-3 h-3 rounded-full ring-2 ring-white/15 shadow-sm flex-shrink-0"
                        style={{
                          background: `radial-gradient(circle at 35% 30%, ${c}dd, ${c})`,
                        }}
                      />
                      <span className="text-slate-100 truncate">{type}</span>
                    </div>
                  ))}
                </div>
              </div>
              {Object.keys(EDGE_COLORS).length > 0 && (
                <div className="border-t border-white/10 pt-2">
                  <div className="font-semibold text-slate-200 mb-1.5 text-[10px] uppercase tracking-wider">관계 타입</div>
                  <div className="space-y-1">
                    {Object.entries(EDGE_COLORS).map(([rel, c]) => (
                      <div key={rel} className="flex items-center gap-2">
                        <div className="w-6 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: c }} />
                        <span className="text-slate-100 truncate">{rel}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="border-t border-white/10 pt-2 text-[10px] text-slate-400 leading-relaxed">
                더블클릭: 시군 전개 · 우클릭: 메뉴 · Shift+클릭: 경로
              </div>
            </div>
          )}
        </div>

        {/* Stats */}
        <div className="absolute bottom-3 left-3 bg-slate-900/75 backdrop-blur-md text-white text-[10px] rounded-xl px-3 py-2 z-10 space-y-0.5 border border-white/10 shadow-lg">
          <div className="font-medium text-slate-100">노드 {viewNodes.length} · 엣지 {viewEdges.length}</div>
          {layout && (
            <div className="text-slate-400">
              레이아웃: {layout === 'force' ? '표준' : layout === 'hierarchical' ? '계층' : '지도'}
            </div>
          )}
          {state.workerLoading && <div className="text-indigo-300">Worker 레이아웃 계산 중...</div>}
          {selected && <div className="text-indigo-200 truncate max-w-[200px]">선택: {selected.label}</div>}
          {state.hovered && state.hovered.obj_id !== selected?.obj_id && (
            <div className="text-slate-400 truncate max-w-[200px]">포인터: {state.hovered.label}</div>
          )}
        </div>

        <MiniMap
          nodes={state.nodePositions}
          transform={{
            x: transformRef.current.x,
            y: transformRef.current.y,
            k: transformRef.current.k,
          }}
          width={width}
          height={height}
        />

        <canvas
          ref={canvasRef}
          data-testid="ontology-graph-canvas"
          role="img"
          aria-label={`온톨로지 그래프, 노드 ${viewNodes.length}개, 엣지 ${viewEdges.length}개${selected ? `, 선택된 노드 ${selected.label}` : ''}`}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          style={{ display: 'block' }}
        />

        {/* BFS 경로 탐색 힌트 */}
        {pathStart && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 bg-indigo-600/90 text-white text-xs px-3 py-1 rounded-full shadow-lg pointer-events-none">
            Shift+클릭으로 경로 탐색 종점 선택
          </div>
        )}

        {/* 에고 네트워크 모드 배너 */}
        {egoNodeId && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-indigo-600/95 text-white text-xs px-3 py-1.5 rounded-full shadow-lg flex items-center gap-2">
            <span>
              {displayNodes.find(n => n.obj_id === egoNodeId)?.label ?? egoNodeId} 중심 보기
            </span>
            <button
              type="button"
              onClick={() => setEgoNodeId(null)}
              className="underline underline-offset-2 hover:text-indigo-100"
            >
              전체 보기로 돌아가기
            </button>
          </div>
        )}

        {/* 노드 호버 툴팁 */}
        {tooltip && !contextMenu && (
          <div
            className="absolute z-30 pointer-events-none bg-gray-800/95 backdrop-blur-sm text-white text-xs rounded-xl px-3 py-2.5 shadow-xl border border-white/10 max-w-[240px]"
            style={{ left: Math.min(tooltip.x, width - 260), top: Math.max(tooltip.y, 4) }}
          >
            <div className="font-semibold text-white mb-0.5 truncate">{tooltip.node.label}</div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-gray-400">{tooltip.node.obj_type}</span>
              {(() => {
                const s = nodeStatusCacheRef.current.get(tooltip.node.obj_id)
                if (!s || s === 'ok') return null
                const cfg = s === 'error'
                  ? { cls: 'bg-red-900/60 text-red-300', label: '오류' }
                  : s === 'stale'
                  ? { cls: 'bg-yellow-900/60 text-yellow-300', label: '만료' }
                  : { cls: 'bg-blue-900/60 text-blue-300', label: '수집중' }
                return <span className={`text-[9px] px-1 py-0.5 rounded ${cfg.cls}`}>{cfg.label}</span>
              })()}
            </div>
            {(tooltip.node.degree ?? 0) > 0 && (
              <div className="text-gray-500 mt-0.5">연결 {tooltip.node.degree}개</div>
            )}
            {pinnedNodesRef.current.has(tooltip.node.obj_id) && (
              <div className="text-indigo-400 mt-0.5 text-[10px]">📌 핀 고정됨</div>
            )}
            <div className="mt-1.5 text-gray-600 text-[10px] border-t border-white/10 pt-1.5 space-y-0.5">
              <div>클릭: 선택 · 더블클릭: AI 질의</div>
              <div>우클릭: 메뉴 · Shift+클릭: 경로</div>
            </div>
          </div>
        )}

        {/* 엣지 호버 툴팁 */}
        {hoveredEdge && !contextMenu && (
          <div
            className="absolute z-30 pointer-events-none bg-gray-700/95 backdrop-blur-sm text-white text-[11px] rounded-lg px-2.5 py-1.5 shadow-lg border border-white/10"
            style={{ left: Math.min(hoveredEdge.x, width - 160), top: Math.max(hoveredEdge.y, 4) }}
          >
            <div className="font-medium text-gray-200">{hoveredEdge.rel}</div>
            <div className="text-gray-500">가중치 {hoveredEdge.weight}</div>
          </div>
        )}

        {/* 우클릭 컨텍스트 메뉴 */}
        {contextMenu && (
          <div
            className="absolute z-50 bg-gray-800/98 backdrop-blur-sm rounded-xl shadow-2xl border border-white/15 py-1.5 min-w-[168px]"
            style={{
              left: Math.min(contextMenu.x, width - 180),
              top: Math.min(contextMenu.y, height - 220),
            }}
          >
            <div className="px-3 py-1.5 text-[10px] text-gray-400 font-medium border-b border-white/10 mb-1 truncate">
              {contextMenu.node.label}
              <span className="ml-1.5 text-gray-600">{contextMenu.node.obj_type}</span>
            </div>
            {[
              {
                label: '노드 선택',
                icon: '◎',
                onClick: () => {
                  setSelected({ ...contextMenu.node })
                  onSelectProp?.({ ...contextMenu.node })
                },
              },
              {
                label: 'AI 질의',
                icon: '✦',
                onClick: () => onDoubleClick?.({ ...contextMenu.node }),
              },
              {
                label: '화면 중앙',
                icon: '⊕',
                onClick: () => focusNode(contextMenu.node.obj_id),
              },
              {
                label: '이 노드만 보기',
                icon: '◈',
                onClick: () => setEgoNodeId(contextMenu.node.obj_id),
              },
              {
                label: '경로 시작점 설정',
                icon: '→',
                onClick: () => {
                  setPathStart(contextMenu.node.obj_id)
                  setHighlightPath(new Set([contextMenu.node.obj_id]))
                  setHighlightPathEdges(new Set())
                },
              },
              {
                label: pinnedNodesRef.current.has(contextMenu.node.obj_id) ? '핀 해제' : '핀 고정',
                icon: '📌',
                onClick: () => {
                  const n = nodesRef.current.find(x => x.obj_id === contextMenu.node.obj_id)
                  if (!n) return
                  if (pinnedNodesRef.current.has(n.obj_id)) {
                    pinnedNodesRef.current.delete(n.obj_id)
                    n.fx = null; n.fy = null
                  } else {
                    pinnedNodesRef.current.add(n.obj_id)
                    n.fx = n.x; n.fy = n.y
                  }
                  simRef.current?.alpha(0.1).restart()
                },
              },
            ].map(item => (
              <button
                key={item.label}
                onClick={() => { item.onClick(); setContextMenu(null) }}
                className="w-full text-left flex items-center gap-2 px-3 py-1.5 text-xs text-gray-200 hover:bg-white/10 transition-colors"
              >
                <span className="text-gray-500 w-4 text-center flex-shrink-0">{item.icon}</span>
                {item.label}
              </button>
            ))}
          </div>
        )}

        {/* 지도 오버레이 — Kakao 지도 패널 */}
        {showMap && (
          <div className="absolute bottom-14 left-3 z-20 rounded-xl overflow-hidden shadow-xl w-80 h-72 border border-gray-200 dark:border-white/10 bg-white dark:bg-gray-900">
            <KakaoOntologyMap
              nodes={viewNodes}
              links={viewEdges}
              selectedId={selected?.obj_id ?? null}
              onSelect={node => {
                setSelected(node ? { ...node } : null)
                onSelectProp?.(node)
              }}
              className="w-full h-full"
            />
          </div>
        )}

        {viewNodes.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-gray-400 dark:text-gray-500 text-sm">
            온톨로지를 먼저 재구축하세요 (우측 상단 버튼)
          </div>
        )}
      </div>

      {/* 키보드 접근 가능한 노드/범례 목록 */}
      {viewNodes.length > 0 && (
        <details className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-sm group">
          <summary className="cursor-pointer font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
            <span>그래프 범례 및 노드 목록</span>
            <span className="text-xs text-gray-400 dark:text-gray-300">(노드 {viewNodes.length}개)</span>
          </summary>
          <div className="mt-3 space-y-4 max-h-72 overflow-y-auto">
            <div>
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">노드 타입 범례</p>
              <ul className="flex flex-wrap gap-3" aria-label="노드 타입 범례">
                {Object.entries(NODE_COLORS).map(([type, color]) => (
                  <li key={type} className="flex items-center gap-1.5 text-xs text-gray-700 dark:text-gray-300">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: color }} />
                    {type}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">노드 목록 (처음 50개)</p>
              <ul className="space-y-1" aria-label="온톨로지 노드 목록">
                {viewNodes.slice(0, 50).map(n => (
                  <li key={n.obj_id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(n)
                        onSelectProp?.(n)
                      }}
                      className="w-full text-left flex items-center gap-2 px-2 py-1 rounded hover:bg-gray-50 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-colors duration-150"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: NODE_COLORS[n.obj_type] ?? DEFAULT_NODE_COLOR }}
                      />
                      <span className="text-xs text-gray-700 dark:text-gray-300 truncate">{n.label}</span>
                      <span className="text-[10px] text-gray-400 dark:text-gray-500 flex-shrink-0">{n.obj_type}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {viewNodes.length > 50 && (
                <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-2">
                  외 {viewNodes.length - 50}개 노드가 더 있습니다.
                </p>
              )}
            </div>
          </div>
        </details>
      )}

      {selected && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: NODE_COLORS[selected.obj_type] ?? DEFAULT_NODE_COLOR }}
              />
              <span className="font-medium text-gray-800 dark:text-gray-200">{selected.label}</span>
              <span className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-full">
                {selected.obj_type}
              </span>
              <span className="text-xs text-gray-400 dark:text-gray-500">연결 {degrees.get(selected.obj_id) ?? 0}개</span>
            </div>
            <button
              onClick={() => {
                setSelected(null)
                onSelectProp?.(null)
              }}
              className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 text-xs transition-colors duration-150"
            >
              닫기
            </button>
          </div>
          {Object.keys(selectedProps).length > 0 ? (
            <table className="text-xs w-full">
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {Object.entries(selectedProps).map(([k, v]) => (
                  <tr key={k}>
                    <td className="py-1 pr-4 text-gray-500 dark:text-gray-400 font-medium w-32">{k}</td>
                    <td className="py-1 text-gray-800 dark:text-gray-200">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-gray-400 dark:text-gray-500">속성 없음 (ID: {selected.obj_id})</p>
          )}
        </div>
      )}
    </div>
  )
}
