import { buildDynamicTools } from '@/lib/ai/tools'

function mockSupabase(rows: Record<string, unknown>[]) {
  return {
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockResolvedValue({ data: rows }),
      }),
    }),
  } as never
}

describe('buildDynamicTools', () => {
  it('기본 도구 5개를 항상 포함한다', async () => {
    const tools = await buildDynamicTools(mockSupabase([]))
    const names = tools.map((t) => t.function.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'query_dataset',
        'list_datasets',
        'run_ontology_action',
        'run_sql',
        'search_catalog',
      ]),
    )
  })

  it('ai_ready 데이터셋마다 query_dataset_<id> 도구를 만든다', async () => {
    const tools = await buildDynamicTools(
      mockSupabase([
        {
          dataset_id: 'youth-01',
          title: '청년인구',
          description: '시군별',
          theme: '인구',
          keywords: '청년',
          table_name: 'youth_pop',
          rows: 18,
        },
      ]),
    )
    const dyn = tools.find((t) => t.function.name === 'query_dataset_youth-01')
    expect(dyn).toBeDefined()
    expect(dyn!.function.description).toContain('청년인구')
  })

  it('동적 도구는 40개로 상한한다', async () => {
    const rows = Array.from({ length: 55 }, (_, i) => ({
      dataset_id: `ds-${i}`,
      title: `데이터셋 ${i}`,
      description: null,
      theme: null,
      keywords: null,
      table_name: `t_${i}`,
      rows: 1,
    }))
    const tools = await buildDynamicTools(mockSupabase(rows))
    const dynamicCount = tools.filter((t) => t.function.name.startsWith('query_dataset_')).length
    expect(dynamicCount).toBe(40)
    // 기본 5개 + 동적 40
    expect(tools.length).toBe(45)
  })

  it('run_ontology_action action_key enum이 있다', async () => {
    const tools = await buildDynamicTools(mockSupabase([]))
    const onto = tools.find((t) => t.function.name === 'run_ontology_action')!
    const props = onto.function.parameters.properties as {
      action_key: { enum: string[] }
    }
    expect(props.action_key.enum).toEqual(['settlement', 'housing', 'employment'])
  })
})
