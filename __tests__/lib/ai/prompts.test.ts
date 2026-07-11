import { buildSystemPrompt, buildSqlModeHint } from '@/lib/ai/prompts'

describe('buildSystemPrompt', () => {
  it('컨텍스트 없이도 기본 역할 문구를 포함한다', () => {
    const p = buildSystemPrompt([])
    expect(p).toContain('이음')
    expect(p).toContain('검색된 컨텍스트 없음')
    expect(p).toContain('run_ontology_action')
    expect(p).toContain('search_catalog')
  })

  it('카탈로그·온톨로지 소스를 번호 목록으로 넣는다', () => {
    const p = buildSystemPrompt([
      {
        source: 'catalog',
        title: '청년인구',
        snippet: '시군별 청년인구',
        url: '/portal?id=1',
      },
      {
        source: 'ontology',
        title: '창원시',
        snippet: '시군 노드',
        details: '연결 3건',
      },
    ])
    expect(p).toContain('[catalog] 청년인구')
    expect(p).toContain('[ontology] 창원시')
    expect(p).toContain('연결 3건')
    expect(p).toContain('/portal?id=1')
  })

  it('의도 힌트 블록을 붙인다', () => {
    const p = buildSystemPrompt([], '\n\n## 이번 질문 도구 힌트\n- 추천 도구: list_datasets\n')
    expect(p).toContain('이번 질문 도구 힌트')
    expect(p).toContain('list_datasets')
  })
})

describe('buildSqlModeHint', () => {
  it('SELECT 전용 안내를 포함한다', () => {
    expect(buildSqlModeHint()).toMatch(/SELECT/i)
  })
})
