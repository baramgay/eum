import {
  executeToolCall,
  isPrimaryToolResult,
  executeToolCallsParallel,
} from '@/lib/ai/tool-executor'
import type { ToolCall } from '@/lib/ai/gateway'

jest.mock('@/lib/nlquery', () => ({
  answer: jest.fn().mockResolvedValue({
    intent: '정착잠재지수',
    columns: ['sigun', 'score'],
    rows: [{ sigun: '거창군', score: 90 }],
    summary: '정착잠재 결과',
  }),
}))

jest.mock('@/lib/ontology/core', () => ({
  scoreAction: jest.fn().mockResolvedValue([
    {
      rank: 1,
      sigun: '거창군',
      youth_pop: 1000,
      net_migration: 10,
      employees: 500,
      youth_centers: 2,
      priority_score: 88,
    },
  ]),
}))

jest.mock('@/lib/ai/quotas', () => ({
  checkAndIncrementQuota: jest.fn().mockResolvedValue({ allowed: true }),
}))

jest.mock('@/lib/ai/nl-to-sql', () => ({
  generateSql: jest.fn().mockResolvedValue({
    sql: 'SELECT 1',
    explanation: '테스트',
  }),
}))

function catalogChain(data: unknown) {
  const chain: Record<string, jest.Mock> = {}
  chain.select = jest.fn().mockReturnValue(chain)
  chain.eq = jest.fn().mockReturnValue(chain)
  chain.ilike = jest.fn().mockReturnValue(chain)
  chain.or = jest.fn().mockReturnValue(chain)
  chain.limit = jest.fn().mockResolvedValue({ data })
  chain.maybeSingle = jest.fn().mockResolvedValue({ data })
  return chain
}

function makeSupabase(opts: {
  catalogRows?: unknown[]
  catalogSingle?: unknown
  rpcData?: unknown
  rpcError?: { message: string } | null
} = {}) {
  const listChain = catalogChain(opts.catalogRows ?? [])
  const singleChain = catalogChain(opts.catalogSingle ?? null)
  // maybeSingle uses same chain pattern
  singleChain.eq = jest.fn().mockReturnValue(singleChain)
  singleChain.select = jest.fn().mockReturnValue(singleChain)
  singleChain.maybeSingle = jest.fn().mockResolvedValue({ data: opts.catalogSingle ?? null })

  return {
    from: jest.fn((table: string) => {
      if (table === 'catalog') {
        // list vs single: if maybeSingle is called later
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockImplementation(() => ({
              ...listChain,
              maybeSingle: jest.fn().mockResolvedValue({ data: opts.catalogSingle ?? null }),
              ilike: listChain.ilike,
              or: listChain.or,
              limit: listChain.limit,
            })),
          }),
        }
      }
      return listChain
    }),
    rpc: jest.fn().mockResolvedValue({
      data: opts.rpcData ?? [],
      error: opts.rpcError ?? null,
    }),
  } as never
}

function tc(name: string, args: Record<string, unknown> = {}): ToolCall {
  return {
    id: `call_${name}`,
    type: 'function',
    function: { name, arguments: JSON.stringify(args) },
  }
}

describe('isPrimaryToolResult', () => {
  it('주요 도구 이름을 인식한다', () => {
    expect(isPrimaryToolResult('query_dataset')).toBe(true)
    expect(isPrimaryToolResult('query_dataset_abc')).toBe(true)
    expect(isPrimaryToolResult('run_sql')).toBe(true)
    expect(isPrimaryToolResult('search_catalog')).toBe(true)
    expect(isPrimaryToolResult('unknown')).toBe(false)
  })
})

describe('executeToolCall', () => {
  it('알 수 없는 도구는 error JSON', async () => {
    const { content } = await executeToolCall(makeSupabase(), tc('nope'), 'u1', {})
    expect(content).toContain('알 수 없는 도구')
  })

  it('query_dataset → answer 결과', async () => {
    const { result } = await executeToolCall(
      makeSupabase(),
      tc('query_dataset', { intent: '정착잠재지수', sigun: '창원시' }),
      'u1',
      {},
    )
    expect(result?.intent).toBe('정착잠재지수')
    expect(result?.rows).toHaveLength(1)
  })

  it('list_datasets → 카탈로그 행', async () => {
    const sb = makeSupabase({
      catalogRows: [
        {
          dataset_id: 'd1',
          title: '청년',
          theme: '인구',
          keywords: '청년',
          description: 'desc',
          rows: 10,
        },
      ],
    })
    // Fix chain: limit resolves with data
    const { result } = await executeToolCall(sb, tc('list_datasets', { limit: 5 }), 'u1', {})
    expect(result?.intent).toBe('데이터셋목록')
    expect(result?.summary).toMatch(/데이터셋/)
  })

  it('search_catalog → 카탈로그검색 intent', async () => {
    const { result } = await executeToolCall(
      makeSupabase({ catalogRows: [] }),
      tc('search_catalog', { query: '청년' }),
      'u1',
      {},
    )
    expect(result?.intent).toBe('카탈로그검색')
  })

  it('run_ontology_action → 정책액션스코어', async () => {
    const { result } = await executeToolCall(
      makeSupabase(),
      tc('run_ontology_action', { action_key: 'settlement', top: 5 }),
      'u1',
      {},
    )
    expect(result?.intent).toBe('정책액션스코어')
    expect(result?.rows[0].sigun).toBe('거창군')
  })

  it('run_sql → SQL조회', async () => {
    const { result } = await executeToolCall(
      makeSupabase({ rpcData: [{ n: 1 }] }),
      tc('run_sql', { question: '건수' }),
      'u1',
      {},
    )
    expect(result?.intent).toBe('SQL조회')
    expect(result?.rows).toEqual([{ n: 1 }])
  })

  it('동적 데이터셋 + 필터로 SELECT 실행', async () => {
    const sb = makeSupabase({
      catalogSingle: {
        dataset_id: 'ds1',
        title: '테스트셋',
        table_name: 'test_table',
      },
      rpcData: [{ sigun: '창원시', v: 1 }],
    }) as { rpc: jest.Mock }
    const { result } = await executeToolCall(
      sb as never,
      tc('query_dataset_ds1', { filters: ['sigun=창원시'], limit: 10 }),
      'u1',
      {},
    )
    expect(result?.intent).toBe('데이터셋조회:ds1')
    expect(result?.rows).toHaveLength(1)
    expect(sb.rpc).toHaveBeenCalled()
    const sql = sb.rpc.mock.calls[0][1].p_sql as string
    expect(sql).toContain('test_table')
    expect(sql).toContain('sigun')
  })

  it('동적 데이터셋 테이블 없으면 메타만', async () => {
    const { result } = await executeToolCall(
      makeSupabase({
        catalogSingle: { dataset_id: 'ds2', title: '메타만', table_name: null },
      }),
      tc('query_dataset_ds2', {}),
      'u1',
      {},
    )
    expect(result?.rows[0].title).toBe('메타만')
  })
})

describe('executeToolCallsParallel', () => {
  it('여러 호출을 병렬로 실행한다', async () => {
    const out = await executeToolCallsParallel(
      makeSupabase(),
      [
        tc('query_dataset', { intent: '정착잠재지수' }),
        tc('run_ontology_action', { action_key: 'housing' }),
      ],
      'u1',
      {},
    )
    expect(out).toHaveLength(2)
    expect(out[0].exec.result).toBeDefined()
    expect(out[1].exec.result?.intent).toBe('정책액션스코어')
  })
})
