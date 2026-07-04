'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui'
import type { OntologyNode } from '@/lib/ontology-utils'

export interface GraphSearchBarProps {
  nodes: OntologyNode[]
  selectedNodeId?: string | null
  onSelectNode: (node: OntologyNode) => void
}

export default function GraphSearchBar({ nodes, selectedNodeId, onSelectNode }: GraphSearchBarProps) {
  const [searchTerm, setSearchTerm] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  const suggestions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    if (!q) return []
    return nodes
      .filter(n =>
        n.label.toLowerCase().includes(q) ||
        n.obj_type.toLowerCase().includes(q) ||
        n.obj_id.toLowerCase().includes(q)
      )
      .slice(0, 8)
  }, [nodes, searchTerm])

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelect = useCallback((node: OntologyNode) => {
    setSearchTerm('')
    setIsOpen(false)
    onSelectNode(node)
  }, [onSelectNode])

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && suggestions.length > 0) {
      e.preventDefault()
      handleSelect(suggestions[0])
    } else if (e.key === 'Escape') {
      setIsOpen(false)
      inputRef.current?.blur()
    }
  }, [suggestions, handleSelect])

  return (
    <div ref={wrapRef} className="relative mb-3">
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 dark:text-gray-300" />
      <Input
        ref={inputRef}
        type="text"
        role="combobox"
        value={searchTerm}
        onChange={e => { setSearchTerm(e.target.value); setIsOpen(true) }}
        onFocus={() => setIsOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder="노드 이름·유형으로 검색 (정책, 데이터셋, 시군 등)"
        disabled={nodes.length === 0}
        className="w-full max-w-lg pl-11 pr-10 py-2.5 text-sm border border-gray-300 dark:border-gray-600 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900 disabled:bg-gray-100 dark:disabled:bg-gray-800 disabled:text-gray-400 dark:disabled:text-gray-500 shadow-sm"
        aria-label="그래프 노드 검색"
        aria-expanded={isOpen}
        aria-controls={isOpen ? 'graph-search-bar-list' : undefined}
        aria-autocomplete="list"
      />
      {searchTerm && (
        <button
          type="button"
          onClick={() => { setSearchTerm(''); setIsOpen(false); inputRef.current?.focus() }}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-300 hover:text-gray-600 dark:hover:text-gray-400 transition-colors duration-150"
          aria-label="검색어 지우기"
          title="검색어 지우기"
        >
          <X className="w-4 h-4" />
        </button>
      )}
      {isOpen && searchTerm.trim() && (
        <div
          id="graph-search-bar-list"
          className="absolute z-20 mt-1 w-full max-w-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg max-h-72 overflow-y-auto"
          role="listbox"
        >
          {suggestions.length > 0 ? (
            suggestions.map(n => (
              <button
                key={n.obj_id}
                type="button"
                role="option"
                aria-selected={selectedNodeId === n.obj_id}
                onClick={() => handleSelect(n)}
                className={`w-full px-4 py-2.5 text-left text-sm flex items-center justify-between hover:bg-indigo-50 dark:hover:bg-indigo-900/20 ${
                  selectedNodeId === n.obj_id ? 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300' : ''
                }`}
              >
                <span className="truncate pr-2">{n.label}</span>
                <span className="text-xs text-gray-400 dark:text-gray-300 flex-shrink-0">{n.obj_type}</span>
              </button>
            ))
          ) : (
            <div className="px-4 py-2.5 text-xs text-gray-500 dark:text-gray-400">검색 결과 없음</div>
          )}
        </div>
      )}
    </div>
  )
}
