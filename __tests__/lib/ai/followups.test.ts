import { buildFollowUpQuestions } from '@/lib/ai/followups'

describe('buildFollowUpQuestions', () => {
  it('시군이 질문에 있으면 시군 관련 후속을 만든다', () => {
    const qs = buildFollowUpQuestions({ question: '창원시 청년 인구 현황' })
    expect(qs.length).toBeGreaterThan(0)
    expect(qs.some(q => q.includes('창원시'))).toBe(true)
  })

  it('시군이 없으면 일반 추천을 반환한다', () => {
    const qs = buildFollowUpQuestions({ question: '데이터셋 목록' })
    expect(qs.length).toBeGreaterThan(0)
    expect(qs.some(q => q.includes('정착') || q.includes('데이터셋'))).toBe(true)
  })

  it('정책액션 결과면 주거·취업 후속을 제안한다', () => {
    const qs = buildFollowUpQuestions({
      question: '정착 우선지역',
      result: {
        intent: '정책액션스코어',
        columns: ['rank', 'sigun'],
        rows: [{ rank: 1, sigun: '거창군' }],
      },
    })
    expect(qs.some(q => q.includes('주거') || q.includes('취업'))).toBe(true)
  })

  it('max 개수를 지킨다', () => {
    const qs = buildFollowUpQuestions({
      question: '창원시',
      sources: [
        { source: 'catalog', title: 'A', snippet: 'a' },
        { source: 'ontology', title: 'B', snippet: 'b' },
      ],
      max: 2,
    })
    expect(qs.length).toBeLessThanOrEqual(2)
  })

  it('원 질문과 동일한 후속은 넣지 않는다', () => {
    const q = '청년 정착잠재 순위 보여줘'
    const qs = buildFollowUpQuestions({ question: q })
    expect(qs.includes(q)).toBe(false)
  })

  it('데이터셋 목록 결과면 검색·정착 후속을 제안한다', () => {
    const qs = buildFollowUpQuestions({
      question: '목록',
      result: { intent: '데이터셋목록', columns: ['title'], rows: [{ title: 'A' }] },
    })
    expect(qs.some(q => q.includes('검색') || q.includes('정착'))).toBe(true)
  })

  it('제조업 질문은 제조업 후속을 포함한다', () => {
    const qs = buildFollowUpQuestions({ question: '창원시 제조업 사업체' })
    expect(qs.some(q => q.includes('제조업'))).toBe(true)
  })
})
