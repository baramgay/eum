'use client'

/**
 * 온톨로지 그래프 탭 — 몰입형 워크스페이스
 * 좌측 탐색 · 중앙 캔버스 · 우측 상세를 오버레이로 배치해
 * 그래프 면적을 최대화한다.
 */

import { useEffect, useRef, useState } from 'react'
import {
  Network,
  FolderOpen,
  PanelLeftClose,
  PanelLeft,
  X,
  Compass,
  Sparkles,
} from 'lucide-react'
import { EmptyState, Skeleton, Btn } from '@/components/ui'
import OntologyGraph from '../OntologyGraph'
import GraphSearchBar from '../GraphSearchBar'
import DetailPanel from '../panels/DetailPanel'
import NodeListPanel from '../panels/NodeListPanel'
import NodeKpiPanel from '../NodeKpiPanel'
import WorkspacePanel from '../WorkspacePanel'
import type { OntologyGraphData, GraphLayoutType, AnalyticsResult, WorkspaceSnapshot } from '@/lib/ontology/types'
import type { OntologyNode } from '@/lib/ontology-utils'
import type { RelatedDataset, ActionResult } from '../hooks/useOntologyData'
import type { ScenarioKey } from '@/lib/ontology/demo-graph-meta'

interface GraphTabProps {
  graph: OntologyGraphData | null
  loading: boolean
  selectedNode: OntologyNode | null
  onSelectNode: (node: OntologyNode | null) => void
  layout: GraphLayoutType
  onLayoutChange: (layout: GraphLayoutType) => void
  activeRels: string[]
  onAiQuery: (node: OntologyNode) => void
  onExploreNode: (node: OntologyNode) => void
  onDatasetClick: (dataset: RelatedDataset) => void
  relatedDatasets: RelatedDataset[]
  relatedLoading: boolean
  copiedId: boolean
  onCopyId: (id: string) => void
  actionResult: ActionResult | null
  analyticsResult: AnalyticsResult | null
  onBuildOntology: () => void
  activeScenario?: ScenarioKey | null
  onNodeUpdated?: (node: OntologyNode) => void
  onNodeDeleted?: (objId: string) => void
  workspaceSnapshot: WorkspaceSnapshot
  onLoadSnapshot: (snapshot: WorkspaceSnapshot) => void
}

function GraphSkeleton() {
  return (
    <div
      data-testid="graph-skeleton"
      className="h-[min(78vh,820px)] rounded-2xl border border-slate-200 dark:border-slate-700 bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50/40 dark:from-slate-900 dark:via-slate-950 dark:to-indigo-950/30 flex flex-col items-center justify-center animate-pulse"
    >
      <div className="w-20 h-20 rounded-full bg-slate-200/80 dark:bg-slate-700/80 mb-4" />
      <Skeleton className="h-4 w-40 mb-2" />
      <Skeleton className="h-3 w-56" />
    </div>
  )
}

export default function GraphTab({
  graph,
  loading,
  selectedNode,
  onSelectNode,
  layout,
  onLayoutChange,
  activeRels,
  onAiQuery,
  onExploreNode,
  onDatasetClick,
  relatedDatasets,
  relatedLoading,
  copiedId,
  onCopyId,
  actionResult,
  analyticsResult,
  onBuildOntology,
  activeScenario,
  onNodeUpdated,
  onNodeDeleted,
  workspaceSnapshot,
  onLoadSnapshot,
}: GraphTabProps) {
  const [showWorkspace, setShowWorkspace] = useState(false)
  // 모바일: 목록 기본 접힘 — 캔버스 면적 확보
  const [showList, setShowList] = useState(true)
  const [showDetail, setShowDetail] = useState(true)
  const workspaceRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(max-width: 768px)')
    const apply = () => {
      if (mq.matches) setShowList(false)
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])

  // 노드 선택 시 상세 패널 자동 오픈
  useEffect(() => {
    if (selectedNode) setShowDetail(true)
  }, [selectedNode])

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (workspaceRef.current && !workspaceRef.current.contains(e.target as Node)) {
        setShowWorkspace(false)
      }
    }
    if (showWorkspace) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showWorkspace])

  if (loading) return <GraphSkeleton />

  if (!graph?.nodes?.length) {
    return (
      <div data-testid="graph-empty-state" className="h-[min(70vh,720px)]">
        <EmptyState
          icon={<Network />}
          title="그래프 데이터 없음"
          description="온톨로지를 재구축하거나 샘플 시나리오를 선택하면 지식 그래프가 표시됩니다."
          action={{ label: '온톨로지 재구축', onClick: onBuildOntology }}
        />
      </div>
    )
  }

  const nodeCount = graph.nodes.length
  const edgeCount = graph.edges?.length ?? 0

  return (
    <div className="relative" data-testid="graph-workspace">
      {/* 상단 컨텍스트 바 */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mr-auto">
          <Compass className="w-3.5 h-3.5 text-indigo-500" />
          <span className="font-medium text-slate-700 dark:text-slate-200">지식 그래프</span>
          <span className="text-slate-300 dark:text-slate-600">·</span>
          <span>
            {nodeCount.toLocaleString()} 노드 · {edgeCount.toLocaleString()} 관계
          </span>
          {activeScenario && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800">
              <Sparkles className="w-3 h-3" />
              샘플
            </span>
          )}
        </div>

        <Btn
          onClick={() => setShowList(v => !v)}
          variant={showList ? 'primary' : 'secondary'}
          size="sm"
          title="노드 목록 패널"
        >
          {showList ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeft className="w-3.5 h-3.5" />}
          목록
        </Btn>

        <div ref={workspaceRef} className="relative">
          <Btn
            onClick={() => setShowWorkspace(v => !v)}
            variant="secondary"
            size="sm"
            title="화면 상태 저장/불러오기"
            aria-expanded={showWorkspace}
          >
            <FolderOpen className="w-3.5 h-3.5" /> 워크스페이스
          </Btn>
          {showWorkspace && (
            <div
              id="workspace-popover"
              className="absolute right-0 top-10 z-50 w-[340px]"
              data-testid="workspace-popover"
            >
              <WorkspacePanel snapshot={workspaceSnapshot} onLoad={onLoadSnapshot} />
            </div>
          )}
        </div>
      </div>

      {/* 검색 */}
      <div className="mb-3">
        <GraphSearchBar
          nodes={graph.nodes}
          selectedNodeId={selectedNode?.obj_id ?? null}
          onSelectNode={onSelectNode}
        />
      </div>

      {/* 몰입형 캔버스 스테이지 */}
      <div
        className="relative rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-700/90 shadow-lg shadow-slate-900/5 dark:shadow-black/40"
        style={{ height: 'min(78vh, 820px)', minHeight: '360px' }}
      >
        {/* 그래프 — 전면 */}
        <div className="absolute inset-0">
          <OntologyGraph
            nodes={graph.nodes}
            edges={graph.edges ?? []}
            width={1200}
            height={820}
            selectedId={selectedNode?.obj_id ?? null}
            onSelect={onSelectNode}
            onDoubleClick={onAiQuery}
            layout={layout}
            onLayoutChange={onLayoutChange}
            relationFilter={activeRels}
            analysisResult={analyticsResult}
            fillContainer
          />
        </div>

        {/* 좌측 노드 목록 플로팅 */}
        {showList && (
          <aside
            className="absolute left-2 top-2 bottom-2 md:left-3 md:top-3 md:bottom-3 z-20 w-[min(280px,88vw)] md:w-[min(280px,38vw)] flex flex-col rounded-xl overflow-hidden border border-white/20 dark:border-white/10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xl"
            data-testid="graph-node-list-float"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">노드 탐색</span>
              <button
                type="button"
                onClick={() => setShowList(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="목록 닫기"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-auto">
              <NodeListPanel
                nodes={graph.nodes}
                edges={graph.edges ?? []}
                selectedId={selectedNode?.obj_id ?? null}
                onSelect={onSelectNode}
                compact
              />
            </div>
          </aside>
        )}

        {/* 우측 상세 플로팅 */}
        {showDetail && selectedNode && (
          <aside
            className="absolute inset-x-2 bottom-2 top-auto max-h-[55%] md:inset-x-auto md:right-3 md:top-3 md:bottom-3 md:max-h-none z-20 w-auto md:w-[min(340px,42vw)] flex flex-col gap-2 overflow-auto"
            data-testid="graph-detail-float"
          >
            <div className="rounded-xl overflow-hidden border border-white/20 dark:border-white/10 bg-white/94 dark:bg-slate-900/94 backdrop-blur-md shadow-xl">
              <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">노드 상세</span>
                <button
                  type="button"
                  onClick={() => {
                    setShowDetail(false)
                    onSelectNode(null)
                  }}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="상세 닫기"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="max-h-[calc(78vh-80px)] overflow-auto p-2 space-y-2">
                {activeScenario && (
                  <NodeKpiPanel
                    node={selectedNode}
                    scenarioKey={activeScenario}
                    onClose={() => onSelectNode(null)}
                  />
                )}
                <DetailPanel
                  node={selectedNode}
                  actionResult={actionResult}
                  relatedDatasets={relatedDatasets}
                  relatedLoading={relatedLoading}
                  copiedId={copiedId}
                  graphNodes={graph.nodes}
                  graphEdges={graph.edges ?? []}
                  onClose={() => onSelectNode(null)}
                  onCopyId={onCopyId}
                  onAiQuery={onAiQuery}
                  onExploreNode={onExploreNode}
                  onDatasetClick={onDatasetClick}
                  onNodeUpdated={onNodeUpdated}
                  onNodeDeleted={onNodeDeleted}
                  objectTypes={graph.objectTypes}
                />
              </div>
            </div>
          </aside>
        )}

        {/* 선택 없을 때 우측 힌트 */}
        {!selectedNode && (
          <div className="absolute right-3 bottom-3 z-20 max-w-[220px] rounded-xl px-3 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 bg-white/88 dark:bg-slate-900/88 backdrop-blur-md border border-white/30 dark:border-white/10 shadow-lg pointer-events-none">
            <p className="font-semibold text-slate-800 dark:text-slate-100 mb-1">탐색 팁</p>
            <p>노드 클릭 → 상세 · 더블클릭 → AI 질의</p>
            <p>시군 더블클릭 → 소속 전개/접기</p>
            <p>Shift+클릭 두 번 → 경로 탐색</p>
          </div>
        )}
      </div>
    </div>
  )
}
