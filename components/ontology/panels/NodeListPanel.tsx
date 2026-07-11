'use client'

import { useMemo, useState } from 'react'
import { Search, List } from 'lucide-react'
import { Card, Badge, Input } from '@/components/ui'
import type { OntologyNode, OntologyEdge } from '@/lib/ontology-utils'
import { computeDegrees } from '@/lib/ontology-utils'

interface NodeListPanelProps {
  nodes: OntologyNode[]
  edges: OntologyEdge[]
  selectedId: string | null
  onSelect: (node: OntologyNode) => void
  /** 플로팅 패널용 — Card 래퍼·sticky 제거 */
  compact?: boolean
}

const PAGE_SIZE = 60

export default function NodeListPanel({ nodes, edges, selectedId, onSelect, compact = false }: NodeListPanelProps) {
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const [limit, setLimit] = useState(PAGE_SIZE)

  const degrees = useMemo(() => computeDegrees(nodes, edges), [nodes, edges])

  const typeCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const n of nodes) map.set(n.obj_type, (map.get(n.obj_type) ?? 0) + 1)
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [nodes])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return nodes
      .filter(n => (typeFilter ? n.obj_type === typeFilter : true))
      .filter(n => (q ? n.label.toLowerCase().includes(q) || n.obj_id.toLowerCase().includes(q) : true))
      .sort((a, b) => (degrees.get(b.obj_id) ?? 0) - (degrees.get(a.obj_id) ?? 0))
  }, [nodes, search, typeFilter, degrees])

  const body = (
    <div className="space-y-3" data-testid="node-list-panel">
      {!compact && (
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
          <List className="w-4 h-4 text-gray-400" /> 노드 목록
        </h3>
        <Badge variant="gray" size="sm">{filtered.length}개</Badge>
      </div>
      )}
      {compact && (
        <div className="flex items-center justify-end px-1">
          <Badge variant="gray" size="sm">{filtered.length}개</Badge>
        </div>
      )}

      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <Input
          value={search}
          onChange={e => { setSearch(e.target.value); setLimit(PAGE_SIZE) }}
          placeholder="이름·ID 검색"
          className="w-full h-8 pl-8 pr-2 text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          aria-label="노드 목록 검색"
        />
      </div>

      <div className="flex flex-wrap gap-1">
        {typeCounts.map(([type, count]) => (
          <button
            key={type}
            onClick={() => { setTypeFilter(prev => (prev === type ? null : type)); setLimit(PAGE_SIZE) }}
            className={`text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
              typeFilter === type
                ? 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                : 'text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
            }`}
          >
            {type} {count}
          </button>
        ))}
      </div>

      <ul className={`${compact ? 'max-h-none' : 'max-h-[440px]'} overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800 -mx-1 px-1`}>
        {filtered.slice(0, limit).map(n => (
          <li key={n.obj_id}>
            <button
              onClick={() => onSelect(n)}
              className={`w-full text-left px-2 py-1.5 rounded-md transition-colors ${
                selectedId === n.obj_id
                  ? 'bg-indigo-50 dark:bg-indigo-900/20'
                  : 'hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
            >
              <span className="block text-xs font-medium text-gray-800 dark:text-gray-200 truncate">{n.label}</span>
              <span className="block text-[10px] text-gray-400 dark:text-gray-500">
                {n.obj_type} · 연결 {degrees.get(n.obj_id) ?? 0}
              </span>
            </button>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="py-6 text-center text-xs text-gray-400 dark:text-gray-500">조건에 맞는 노드가 없습니다</li>
        )}
      </ul>

      {filtered.length > limit && (
        <button
          onClick={() => setLimit(v => v + PAGE_SIZE)}
          className="w-full py-1.5 text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 border border-gray-200 dark:border-gray-700 rounded-lg transition-colors"
        >
          더 보기 ({filtered.length - limit}개 남음)
        </button>
      )}
    </div>
  )

  if (compact) return body
  return (
    <Card className="h-fit lg:sticky lg:top-4" data-testid="node-list-panel-card">
      {body}
    </Card>
  )
}
