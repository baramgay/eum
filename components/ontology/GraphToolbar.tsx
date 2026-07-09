'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  RotateCcw,
  Pause,
  Play,
  Maximize,
  Minimize,
  Camera,
  Move,
  ZoomIn,
  ZoomOut,
  RefreshCw,
  LayoutTemplate,
  SlidersHorizontal,
  HelpCircle,
} from 'lucide-react'
import { Btn, Input, Select } from '@/components/ui'
import type { GraphLayoutType } from '@/lib/ontology/types'
import type { OntologyNode } from '@/lib/ontology-utils'
import { extractGeoCoord } from '@/lib/ontology/layout-helpers'

export interface GraphToolbarProps {
  layout: GraphLayoutType
  onLayoutChange: (layout: GraphLayoutType) => void
  paused: boolean
  onTogglePhysics: () => void
  onReheat: () => void
  onFit: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onResetZoom: () => void
  fullscreen: boolean
  onToggleFullscreen: () => void
  exporting: boolean
  onExportPng: () => void
  activeRels: Set<string>
  relTypes: string[]
  edgeColors: Record<string, string>
  showNodeLabels: boolean
  onToggleNodeLabels: () => void
  showRelLabels: boolean
  onToggleRelLabels: () => void
  onToggleRel: (rel: string) => void
  nodes: OntologyNode[]
  years?: number[]
  yearFilter?: number | null
  onYearChange?: (year: number | null) => void
}

const LAYOUT_OPTIONS: { value: GraphLayoutType; label: string; title: string }[] = [
  { value: 'force',        label: '표준',   title: '물리 기반 자동 배치' },
  { value: 'hierarchical', label: '계층',   title: '상하 구조 트리 배치' },
  { value: 'geo',          label: '지도',   title: '실제 지리좌표 배치 + 지도 오버레이' },
]

export default function GraphToolbar({
  layout,
  onLayoutChange,
  paused,
  onTogglePhysics,
  onReheat,
  onFit,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  fullscreen,
  onToggleFullscreen,
  exporting,
  onExportPng,
  activeRels,
  relTypes,
  edgeColors,
  showNodeLabels,
  onToggleNodeLabels,
  showRelLabels,
  onToggleRelLabels,
  onToggleRel,
  nodes,
  years = [],
  yearFilter,
  onYearChange,
}: GraphToolbarProps) {
  const [showHelp, setShowHelp] = useState(false)
  const [showOptions, setShowOptions] = useState(false)
  const helpRef = useRef<HTMLDivElement>(null)
  const optionsRef = useRef<HTMLDivElement>(null)

  const geoNodeCount = useMemo(
    () => nodes.reduce((acc, n) => acc + (extractGeoCoord(n.props) !== null ? 1 : 0), 0),
    [nodes]
  )

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (helpRef.current && !helpRef.current.contains(e.target as Node)) setShowHelp(false)
      if (optionsRef.current && !optionsRef.current.contains(e.target as Node)) setShowOptions(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div className="flex flex-wrap items-center justify-between gap-2" data-testid="graph-toolbar">
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
          <LayoutTemplate className="w-3.5 h-3.5" /> 레이아웃
        </span>
        <Select
          value={layout}
          onChange={e => onLayoutChange(e.target.value as GraphLayoutType)}
          className="text-xs px-2 py-1 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900"
          aria-label="그래프 레이아웃 선택"
          title="레이아웃 방식을 선택합니다"
        >
          {LAYOUT_OPTIONS.map(o => (
            <option key={o.value} value={o.value} title={o.title} disabled={o.value === 'geo' && geoNodeCount === 0}>
              {o.label}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Btn onClick={onZoomIn} variant="secondary" size="sm" title="줌 인 (+)">
          <ZoomIn className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={onZoomOut} variant="secondary" size="sm" title="줌 아웃 (-)">
          <ZoomOut className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={onFit} variant="secondary" size="sm" title="화면 맞춤">
          <Move className="w-3.5 h-3.5" /> 전체 보기
        </Btn>
        <Btn onClick={onToggleFullscreen} variant="secondary" size="sm" title="전체화면">
          {fullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
        </Btn>
        <Btn onClick={onExportPng} loading={exporting} variant="secondary" size="sm" title="PNG 내보내기">
          <Camera className="w-3.5 h-3.5" /> PNG
        </Btn>

        {/* 표시 옵션 드롭다운 */}
        <div ref={optionsRef} className="relative">
          <Btn
            onClick={() => setShowOptions(v => !v)}
            variant={showOptions ? 'primary' : 'secondary'}
            size="sm"
            title="물리·라벨·필터 등 표시 옵션"
            aria-expanded={showOptions}
            aria-controls="display-options-popover"
            data-testid="display-options-button"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> 표시 옵션
          </Btn>

          {showOptions && (
            <div
              id="display-options-popover"
              className="absolute right-0 top-9 z-50 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl p-4 w-[300px] space-y-4"
              data-testid="display-options-popover"
            >
              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">물리 시뮬레이션</p>
                <div className="flex items-center gap-2">
                  <Btn onClick={onTogglePhysics} variant="secondary" size="sm" title="물리 시뮬레이션 켜기/끄기">
                    {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    {paused ? '재개' : '정지'}
                  </Btn>
                  <Btn onClick={onReheat} variant="secondary" size="sm" title="물리 기반 자동 재배치">
                    <RefreshCw className="w-3.5 h-3.5" /> 재배치
                  </Btn>
                  <Btn onClick={onResetZoom} variant="secondary" size="sm" title="초기 위치로 복귀">
                    <RotateCcw className="w-3.5 h-3.5" /> 초기화
                  </Btn>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">라벨</p>
                <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showNodeLabels}
                    onChange={onToggleNodeLabels}
                    className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                  />
                  노드명 표시
                </label>
                <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showRelLabels}
                    onChange={onToggleRelLabels}
                    className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                  />
                  관계명 표시
                </label>
              </div>

              {relTypes.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">관계 필터</p>
                  <div className="flex flex-wrap gap-1">
                    {relTypes.map(rel => (
                      <button
                        key={rel}
                        onClick={() => onToggleRel(rel)}
                        title={`관계 "${rel}" ${activeRels.has(rel) ? '숨기기' : '표시'}`}
                        className={`text-[11px] px-2 py-0.5 rounded-full border transition-colors ${
                          activeRels.has(rel)
                            ? 'text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600'
                            : 'text-gray-400 dark:text-gray-300 border-gray-200 dark:border-gray-700 line-through'
                        }`}
                        style={{ backgroundColor: activeRels.has(rel) ? `${edgeColors[rel]}33` : 'transparent' }}
                      >
                        {rel}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {years.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">연도 필터</p>
                  <div className="flex items-center gap-2">
                    <Input
                      type="range"
                      min={years[0]}
                      max={years[years.length - 1]}
                      step={1}
                      value={yearFilter ?? years[years.length - 1]}
                      onChange={e => onYearChange?.(Number(e.target.value))}
                      className="flex-1 accent-indigo-600"
                      aria-label="연도 필터"
                      title={`연도 필터: ${yearFilter ?? years[years.length - 1]}년`}
                    />
                    <span className="text-xs text-gray-600 dark:text-gray-300 w-10 text-right">
                      {yearFilter ?? '전체'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onYearChange?.(null)}
                      title="전체 연도 표시"
                      className={`text-[11px] px-2 py-0.5 rounded-full border ${
                        yearFilter === null
                          ? 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                          : 'text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
                      }`}
                    >
                      전체
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 도움말 */}
        <div ref={helpRef} className="relative">
          <button
            type="button"
            title="도움말"
            onClick={() => setShowHelp(v => !v)}
            className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-xs font-bold"
            aria-label="그래프 도움말"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>

          {showHelp && (
            <div className="absolute right-0 top-9 z-50 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl p-4 min-w-[280px]">
              <p className="text-xs font-semibold text-gray-700 dark:text-gray-200 mb-2">레이아웃 종류</p>
              <ul className="space-y-1 mb-3">
                {LAYOUT_OPTIONS.map(o => (
                  <li key={o.value} className="flex gap-2 text-xs text-gray-600 dark:text-gray-300">
                    <span className="font-medium text-gray-700 dark:text-gray-200 w-14 flex-shrink-0">{o.label}</span>
                    <span>{o.title}</span>
                  </li>
                ))}
              </ul>
              <div className="border-t border-gray-100 dark:border-gray-700 pt-2 space-y-1">
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  <span className="font-medium text-gray-700 dark:text-gray-200">표시 옵션:</span> 물리 시뮬레이션·라벨·관계/연도 필터를 조절합니다
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  <span className="font-medium text-gray-700 dark:text-gray-200">지도 레이아웃:</span> 좌표 속성(lat/lng) 노드가 있을 때 활성화되며 지도 오버레이가 함께 표시됩니다
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
