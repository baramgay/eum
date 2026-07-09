'use client'

import { useEffect, useMemo, useState } from 'react'
import type { OntologyGraphData } from '@/lib/ontology/types'
import type { OntologyNode } from '@/lib/ontology-utils'
import { computeDegrees } from '@/lib/ontology-utils'

export function useOntologyFilters(
  graph: OntologyGraphData | null,
  saveSearch: (q: string) => void
) {
  const [nodeSearch, setNodeSearch] = useState('')
  const [selectedNode, setSelectedNode] = useState<OntologyNode | null>(null)
  const [typeFilter, setTypeFilter] = useState<string[]>([])
  const [activeRels, setActiveRels] = useState<string[]>([])

  const degrees = useMemo(
    () => computeDegrees(graph?.nodes ?? [], graph?.edges ?? []),
    [graph]
  )

  const nodeTypes = useMemo(() => {
    const types = Array.from(new Set((graph?.nodes ?? []).map(n => n.obj_type)))
    return types.sort((a, b) => a.localeCompare(b, 'ko'))
  }, [graph])

  useEffect(() => {
    if (graph) {
      setTypeFilter(nodeTypes)
      const rels = Array.from(new Set(graph.edges?.map(e => e.rel) ?? []))
      setActiveRels(rels)
    }
  }, [graph, nodeTypes])

  return {
    nodeSearch,
    setNodeSearch,
    selectedNode,
    setSelectedNode,
    typeFilter,
    setTypeFilter,
    activeRels,
    setActiveRels,
    degrees,
  }
}
