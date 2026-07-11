import type { SupabaseClient } from '@supabase/supabase-js'
import { answer, type QueryResult } from '@/lib/nlquery'
import { scoreAction } from '@/lib/ontology/core'
import { checkAndIncrementQuota } from '@/lib/ai/quotas'
import { generateSql, type AccessScope } from '@/lib/ai/nl-to-sql'
import type { ToolCall } from '@/lib/ai/gateway'

export interface ToolExecResult {
  content: string
  result?: QueryResult
}

function safeJsonParse<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}

/**
 * LLM tool_call 한 건을 실행한다. 경로: query_dataset / list / search / ontology / sql / 동적 데이터셋.
 */
export async function executeToolCall(
  supabase: SupabaseClient,
  call: ToolCall,
  userId: string,
  scope: AccessScope,
): Promise<ToolExecResult> {
  const args = safeJsonParse<Record<string, unknown>>(call.function.arguments) ?? {}
  const name = call.function.name

  if (name === 'query_dataset') {
    const intent = String(args.intent ?? '')
    const sigun = args.sigun ? String(args.sigun) : undefined
    const question = sigun ? `${sigun} ${intent}` : intent
    const result = await answer(supabase, question, [], {})
    return { content: JSON.stringify(result), result }
  }

  if (name === 'list_datasets' || name === 'search_catalog') {
    const limit = Math.min(
      typeof args.limit === 'number' ? args.limit : name === 'search_catalog' ? 10 : 20,
      50,
    )
    let q = supabase
      .from('catalog')
      .select('dataset_id,title,theme,keywords,description,rows,ai_ready')
      .eq('ai_ready', true)
    if (args.theme) q = q.ilike('theme', `%${String(args.theme)}%`)
    const keyword = args.keyword ? String(args.keyword) : args.query ? String(args.query) : ''
    if (keyword) {
      q = q.or(
        `title.ilike.%${keyword}%,keywords.ilike.%${keyword}%,description.ilike.%${keyword}%`,
      )
    }
    q = q.limit(limit)
    const { data } = await q
    const rows = (data ?? []).map((r) => ({
      dataset_id: r.dataset_id,
      title: r.title,
      theme: r.theme,
      keywords: r.keywords,
      설명: r.description,
      행수: r.rows,
    }))
    const result: QueryResult = {
      intent: name === 'search_catalog' ? '카탈로그검색' : '데이터셋목록',
      columns: ['dataset_id', 'title', 'theme', 'keywords', '설명', '행수'],
      rows,
      source: 'EUM 데이터 카탈로그',
      summary:
        rows.length > 0
          ? `AI 활용 가능 데이터셋 ${rows.length}건을 찾았습니다.`
          : '조건에 맞는 데이터셋이 없습니다.',
    }
    return { content: JSON.stringify(rows), result }
  }

  if (name === 'run_ontology_action') {
    const actionKey = String(args.action_key ?? '')
    const top = Math.min(typeof args.top === 'number' ? args.top : 10, 18)
    const scored = await scoreAction(supabase, actionKey, top)
    const rows = scored.map((r) => ({
      rank: r.rank,
      sigun: r.sigun,
      청년인구: r.youth_pop,
      순이동: r.net_migration,
      종사자: r.employees,
      청년센터: r.youth_centers,
      우선점수: r.priority_score,
    }))
    const actionLabel =
      actionKey === 'housing'
        ? '청년 주거지원'
        : actionKey === 'employment'
          ? '청년 취업지원'
          : '청년 정착지원'
    const result: QueryResult = {
      intent: '정책액션스코어',
      columns: ['rank', 'sigun', '청년인구', '순이동', '종사자', '청년센터', '우선점수'],
      rows,
      source: `온톨로지 액션: ${actionKey}`,
      summary: `${actionLabel} 우선지역 상위 ${rows.length}개 시군 스코어입니다.`,
      topN: top,
    }
    return { content: JSON.stringify(scored), result }
  }

  if (name === 'run_sql') {
    const question = String(args.question ?? '')
    const toolQuota = await checkAndIncrementQuota(userId, supabase)
    if (!toolQuota.allowed) {
      return { content: JSON.stringify({ error: toolQuota.reason ?? '할당량이 초과되었습니다' }) }
    }

    const generated = await generateSql(supabase, question, { scope })
    if (!generated) {
      return { content: JSON.stringify({ error: 'SQL 생성에 실패했습니다' }) }
    }

    const { data, error } = await supabase.rpc('run_select_sql_safe', { p_sql: generated.sql })
    const sqlRows = Array.isArray(data) ? data : []
    const columns = sqlRows.length > 0 ? Object.keys(sqlRows[0]) : []

    const result: QueryResult = {
      intent: 'SQL조회',
      columns,
      rows: sqlRows,
      source: generated.sql,
    }

    return {
      content: JSON.stringify({
        sql: generated.sql,
        explanation: generated.explanation,
        rows: sqlRows,
        error: error?.message ?? null,
      }),
      result: error ? undefined : result,
    }
  }

  const dynamicMatch = name.match(/^query_dataset_(.+)$/)
  if (dynamicMatch) {
    const datasetId = dynamicMatch[1]
    const limit = typeof args.limit === 'number' ? Math.min(args.limit, 100) : 20
    const filters = Array.isArray(args.filters)
      ? args.filters.map(String).filter(Boolean)
      : []

    const { data: catalogRow } = await supabase
      .from('catalog')
      .select('dataset_id,title,table_name')
      .eq('dataset_id', datasetId)
      .maybeSingle()

    if (catalogRow?.table_name && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(catalogRow.table_name)) {
      const safeTable = catalogRow.table_name
      const whereParts: string[] = []
      for (const f of filters.slice(0, 5)) {
        const m = f.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/)
        if (!m) continue
        const col = m[1]
        const raw = m[2].trim().replace(/^['"]|['"]$/g, '')
        const safeVal = raw.replace(/'/g, "''").slice(0, 80)
        if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(col) && safeVal) {
          whereParts.push(`"${col}" = '${safeVal}'`)
        }
      }
      const whereSql = whereParts.length ? ` WHERE ${whereParts.join(' AND ')}` : ''
      const { data, error } = await supabase.rpc('run_select_sql_safe', {
        p_sql: `SELECT * FROM "${safeTable}"${whereSql} LIMIT ${limit}`,
      })
      const rows = Array.isArray(data) ? data : []
      const result: QueryResult = {
        intent: `데이터셋조회:${datasetId}`,
        columns: rows.length > 0 ? Object.keys(rows[0]) : [],
        rows,
        source: catalogRow.title ?? datasetId,
        summary: `${catalogRow.title ?? datasetId}에서 ${rows.length}행을 조회했습니다.`,
        filterDescription: whereParts.length ? whereParts.join(', ') : undefined,
      }
      return {
        content: JSON.stringify({ rows, error: error?.message ?? null, filters: whereParts }),
        result: error ? undefined : result,
      }
    }

    const result: QueryResult = {
      intent: `데이터셋조회:${datasetId}`,
      columns: ['dataset_id', 'title'],
      rows: catalogRow ? [{ dataset_id: catalogRow.dataset_id, title: catalogRow.title }] : [],
      source: catalogRow?.title ?? datasetId,
    }
    return { content: JSON.stringify(result.rows), result }
  }

  return { content: JSON.stringify({ error: `알 수 없는 도구: ${name}` }) }
}

/** 표·결과 UI에 우선 노출할 도구인지 */
export function isPrimaryToolResult(name: string): boolean {
  return (
    name === 'query_dataset' ||
    name.startsWith('query_dataset_') ||
    name === 'run_ontology_action' ||
    name === 'run_sql' ||
    name === 'list_datasets' ||
    name === 'search_catalog'
  )
}

/**
 * 동일 라운드의 여러 tool_call을 병렬 실행한다.
 */
export async function executeToolCallsParallel(
  supabase: SupabaseClient,
  calls: ToolCall[],
  userId: string,
  scope: AccessScope,
): Promise<{ call: ToolCall; exec: ToolExecResult }[]> {
  const results = await Promise.all(
    calls.map(async (call) => ({
      call,
      exec: await executeToolCall(supabase, call, userId, scope),
    })),
  )
  return results
}
