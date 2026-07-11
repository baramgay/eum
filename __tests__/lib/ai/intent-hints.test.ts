import {
  detectIntentHints,
  formatIntentHintBlock,
} from '@/lib/ai/intent-hints'

describe('detectIntentHints', () => {
  it('빈 문자열은 null', () => {
    expect(detectIntentHints('')).toBeNull()
    expect(detectIntentHints('   ')).toBeNull()
  })

  it('데이터셋 목록 질문을 감지한다', () => {
    const h = detectIntentHints('AI 활용 가능한 데이터셋 목록 보여줘')
    expect(h).not.toBeNull()
    expect(h!.keys).toContain('catalog_list')
    expect(h!.tools).toEqual(expect.arrayContaining(['list_datasets']))
  })

  it('우선지역·정책 액션을 감지한다', () => {
    const h = detectIntentHints('청년 정착지원 우선지역 선정 결과')
    expect(h!.keys).toEqual(expect.arrayContaining(['ontology_action']))
    expect(h!.tools).toContain('run_ontology_action')
  })

  it('청년 인구 유출입을 감지한다', () => {
    const h = detectIntentHints('창원시 청년 인구 유출입 현황')
    expect(h!.keys).toContain('population')
    expect(h!.tools).toContain('query_dataset')
  })

  it('사업체·제조업을 감지한다', () => {
    const h = detectIntentHints('시군별 제조업 사업체 수')
    expect(h!.keys).toContain('business')
  })

  it('집계·순위는 sql_aggregate', () => {
    const h = detectIntentHints('시군별 평균 소득 상위 5')
    expect(h!.keys).toContain('sql_aggregate')
    expect(h!.tools).toEqual(expect.arrayContaining(['run_sql']))
  })

  it('비교 질문을 감지한다', () => {
    const h = detectIntentHints('창원시와 김해시 비교해줘')
    expect(h!.keys).toContain('compare_sigun')
  })

  it('일반 잡담은 null', () => {
    expect(detectIntentHints('안녕하세요')).toBeNull()
  })
})

describe('formatIntentHintBlock', () => {
  it('null이면 빈 문자열', () => {
    expect(formatIntentHintBlock(null)).toBe('')
  })

  it('힌트가 있으면 추천 도구 문구를 포함한다', () => {
    const h = detectIntentHints('데이터셋 목록')
    const block = formatIntentHintBlock(h)
    expect(block).toContain('이번 질문 도구 힌트')
    expect(block).toContain('list_datasets')
  })
})
