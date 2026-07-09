'use client'

import { useEffect, useRef, useState } from 'react'
import { Network, FolderOpen } from 'lucide-react'
import { Card, EmptyState, Skeleton, Btn } from '@/components/ui'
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
      className="bg-gray-100 dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 h-[400px] md:h-[600px] flex flex-col items-center justify-center animate-pulse"
    >
      <div className="w-16 h-16 rounded-full bg-gray-200 dark:bg-gray-700 mb-4" />
      <Skeleton className="h-4 w-32 mb-2" />
      <Skeleton className="h-3 w-48" />
    </div>
  )
}

function DetailSkeleton() {
  return (
    <Card className="space-y-4">
      <div className="flex items-start justify-between">
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-48" />
        </div>
        <Skeleton className="h-6 w-6 rounded-full" />
      </div>
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-20 w-full" />
    </Card>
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
  const workspaceRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (workspaceRef.current && !workspaceRef.current.contains(e.target as Node)) {
        setShowWorkspace(false)
      }
    }
    if (showWorkspace) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showWorkspace])

  return (
    <div className="grid lg:grid-cols-4 gap-5 items-start">
      <div className="lg:col-span-1 min-w-0 order-2 lg:order-1">
        <NodeListPanel
          nodes={graph?.nodes ?? []}
          edges={graph?.edges ?? []}
          selectedId={selectedNode?.obj_id ?? null}
          onSelect={onSelectNode}
        />
      </div>

      <div className="lg:col-span-2 min-w-0 order-1 lg:order-2">
        {loading ? (
          <GraphSkeleton />
        ) : !graph?.nodes?.length ? (
          <div data-testid="graph-empty-state">
            <EmptyState
              icon={<Network />}
              title="그래프 데이터 없음"
              description="온톨로지를 재구축하면 그래프가 생성됩니다."
              action={{ label: '온톨로지 재구축', onClick: onBuildOntology }}
            />
          </div>
        ) : (
          <>
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <GraphSearchBar
                  nodes={graph.nodes}
                  selectedNodeId={selectedNode?.obj_id ?? null}
                  onSelectNode={onSelectNode}
                />
              </div>
              <div ref={workspaceRef} className="relative flex-shrink-0">
                <Btn
                  onClick={() => setShowWorkspace(v => !v)}
                  variant="secondary"
                  size="sm"
                  title="현재 화면 상태 저장/불러오기"
                  aria-expanded={showWorkspace}
                  aria-controls="workspace-popover"
                >
                  <FolderOpen className="w-3.5 h-3.5" /> 워크스페이스
                </Btn>
                {showWorkspace && (
                  <div id="workspace-popover" className="absolute right-0 top-10 z-50 w-[340px]" data-testid="workspace-popover">
                    <WorkspacePanel snapshot={workspaceSnapshot} onLoad={onLoadSnapshot} />
                  </div>
                )}
              </div>
            </div>
            <OntologyGraph
              nodes={graph.nodes}
              edges={graph.edges ?? []}
              width={900}
              height={600}
              selectedId={selectedNode?.obj_id ?? null}
              onSelect={onSelectNode}
              onDoubleClick={onAiQuery}
              layout={layout}
              onLayoutChange={onLayoutChange}
              relationFilter={activeRels}
              analysisResult={analyticsResult}
            />
          </>
        )}
      </div>

      <div className="lg:col-span-1 min-w-0 space-y-4 order-3">
        {selectedNode && activeScenario ? (
          <>
            <NodeKpiPanel
              node={selectedNode}
              scenarioKey={activeScenario}
              onClose={() => onSelectNode(null)}
            />
            <DetailPanel
              node={selectedNode}
              actionResult={actionResult}
              relatedDatasets={relatedDatasets}
              relatedLoading={relatedLoading}
              copiedId={copiedId}
              graphNodes={graph?.nodes ?? []}
              graphEdges={graph?.edges ?? []}
              onClose={() => onSelectNode(null)}
              onCopyId={onCopyId}
              onAiQuery={onAiQuery}
              onExploreNode={onExploreNode}
              onDatasetClick={onDatasetClick}
              onNodeUpdated={onNodeUpdated}
              onNodeDeleted={onNodeDeleted}
              objectTypes={graph?.objectTypes}
            />
          </>
        ) : selectedNode ? (
          <DetailPanel
            node={selectedNode}
            actionResult={actionResult}
            relatedDatasets={relatedDatasets}
            relatedLoading={relatedLoading}
            copiedId={copiedId}
            graphNodes={graph?.nodes ?? []}
            graphEdges={graph?.edges ?? []}
            onClose={() => onSelectNode(null)}
            onCopyId={onCopyId}
            onAiQuery={onAiQuery}
            onExploreNode={onExploreNode}
            onDatasetClick={onDatasetClick}
            onNodeUpdated={onNodeUpdated}
            onNodeDeleted={onNodeDeleted}
            objectTypes={graph?.objectTypes}
          />
        ) : relatedLoading ? (
          <DetailSkeleton />
        ) : (
          <Card className="text-center text-gray-400 dark:text-gray-300 py-10">
            <Network className="w-10 h-10 mx-auto mb-3 text-gray-300 dark:text-gray-200" />
            <p className="text-sm">그래프의 노드를 클릭하면<br />상세 정보와 연관 개체를 확인할 수 있습니다.</p>
            <p className="text-xs mt-2 text-gray-300 dark:text-gray-200">더블 클릭 시 AI 질의로 이동합니다.</p>
          </Card>
        )}
      </div>
    </div>
  )
}
