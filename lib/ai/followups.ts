import type { RetrievedSource } from './retriever'
import type { QueryResult } from '@/lib/nlquery'

const SIGUN_RE =
  /(창원시|진주시|통영시|사천시|김해시|밀양시|거제시|양산시|의령군|함안군|창녕군|고성군|남해군|하동군|산청군|함양군|거창군|합천군)/

/**
 * 질문·검색 결과·도구 결과 기반으로 후속 질문 후보를 만든다.
 * LLM 추가 호출 없이 규칙 기반으로 생성한다 (할당량·지연 최소화).
 */
export function buildFollowUpQuestions(params: {
  question: string
  sources?: RetrievedSource[]
  result?: QueryResult | null
  max?: number
}): string[] {
  const max = params.max ?? 4
  const q = params.question.trim()
  const out: string[] = []
  const seen = new Set<string>()

  const push = (s: string) => {
    const t = s.trim()
    if (!t || t === q || seen.has(t)) return
    seen.add(t)
    out.push(t)
  }

  const sigun = q.match(SIGUN_RE)?.[1] ?? params.result?.sigun ?? null
  const otherSigun = sigun === '창원시' ? '김해시' : '창원시'

  if (sigun) {
    push(`${sigun} 청년 인구 유출입 현황`)
    push(`${sigun} 사업체·고용 현황`)
    push(`${sigun}과 ${otherSigun} 비교해줘`)
  } else {
    push('청년 정착잠재 순위 보여줘')
    push('청년 인구 유입이 많은 시군')
  }

  // 소스 기반
  for (const s of params.sources ?? []) {
    if (s.source === 'catalog' && s.title) {
      push(`${s.title} 관련 데이터 요약해줘`)
    }
    if (s.source === 'ontology' && s.title) {
      push(`${s.title} 관련 정책 우선지역 알려줘`)
    }
    if (out.length >= max) break
  }

  // 도구 결과 기반
  if (params.result?.intent === '정책액션스코어') {
    push('청년 주거지원 우선지역도 보여줘')
    push('청년 취업지원 우선지역 순위')
  }
  if (params.result?.intent === 'SQL조회') {
    push('같은 조건으로 시군별 순위를 보여줘')
  }
  if (params.result?.intent === '데이터셋목록' || params.result?.intent === '카탈로그검색') {
    push('청년 관련 데이터셋만 검색해줘')
    push('정착잠재지수 순위 보여줘')
  }
  if (params.result?.intent?.startsWith('데이터셋조회:')) {
    push('이 데이터를 시군별로 집계해줘')
  }
  if (params.result?.rows?.length) {
    const first = params.result.rows[0]
    const maybeSigun = first?.sigun ?? first?.시군 ?? first?.sigun_nm
    if (typeof maybeSigun === 'string' && maybeSigun.length >= 2) {
      push(`${maybeSigun} 상세 현황`)
    }
  }

  // 질문 키워드 보강
  if (/제조업|사업체|고용/.test(q)) {
    push('시군별 제조업 사업체 순위')
  }
  if (/시설|청년센터/.test(q)) {
    push('시군별 청년센터 현황')
  }

  // 카탈로그/온톨로지 탐색 유도
  push('AI 활용 가능한 데이터셋 목록 보여줘')
  push('정착지원 우선지역 선정 결과')

  return out.slice(0, max)
}
