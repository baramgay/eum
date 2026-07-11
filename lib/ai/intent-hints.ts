/**
 * 질문 문장에서 규칙 기반 의도를 추정해 LLM 도구 선택 힌트를 만든다.
 * 추가 LLM 호출 없이 1라운드 도구 적중률을 높인다.
 */

export type IntentHintKey =
  | 'catalog_list'
  | 'catalog_search'
  | 'ontology_action'
  | 'settlement'
  | 'population'
  | 'business'
  | 'facility'
  | 'income'
  | 'sql_aggregate'
  | 'compare_sigun'

export interface IntentHint {
  keys: IntentHintKey[]
  tools: string[]
  note: string
}

const RULES: { key: IntentHintKey; re: RegExp; tools: string[]; note: string }[] = [
  {
    key: 'catalog_list',
    re: /데이터셋\s*(목록|리스트)|목록\s*보여|ai\s*활용|카탈로그\s*목록|어떤\s*데이터/,
    tools: ['list_datasets', 'search_catalog'],
    note: '데이터셋 목록·탐색 → list_datasets 또는 search_catalog',
  },
  {
    key: 'catalog_search',
    re: /데이터\s*찾|검색|관련\s*데이터|데이터셋\s*알려/,
    tools: ['search_catalog', 'list_datasets'],
    note: '키워드 검색 → search_catalog',
  },
  {
    key: 'ontology_action',
    re: /우선지역|정책\s*액션|스코어|정착지원|주거지원|취업지원/,
    tools: ['run_ontology_action'],
    note: '정책 우선지역 → run_ontology_action (settlement|housing|employment)',
  },
  {
    key: 'settlement',
    re: /정착\s*잠재|정착잠재|정착\s*순위/,
    tools: ['query_dataset', 'run_ontology_action'],
    note: '정착잠재 → query_dataset(intent=정착잠재지수) 또는 run_ontology_action',
  },
  {
    key: 'population',
    re: /청년\s*인구|인구\s*유출|인구\s*유입|순이동|유출입/,
    tools: ['query_dataset'],
    note: '청년인구·유출입 → query_dataset(intent=청년인구 유출입)',
  },
  {
    key: 'business',
    re: /사업체|고용|종사자|제조업/,
    tools: ['query_dataset'],
    note: '사업체·고용 → query_dataset(intent=사업체·고용 또는 제조업 사업체)',
  },
  {
    key: 'facility',
    re: /시설|청년센터|공공시설|복지시설/,
    tools: ['query_dataset'],
    note: '시설 → query_dataset(intent=공공시설)',
  },
  {
    key: 'income',
    re: /소득|신용|금융/,
    tools: ['query_dataset'],
    note: '소득·신용 → query_dataset(intent=소득·신용 현황)',
  },
  {
    key: 'sql_aggregate',
    re: /집계|평균|합계|상위\s*\d|순위\s*보여|그룹|시군별\s*비교|몇\s*개|몇\s*건/,
    tools: ['run_sql', 'query_dataset'],
    note: '집계·순위·조건부 조회 → run_sql 또는 query_dataset',
  },
  {
    key: 'compare_sigun',
    re: /비교|대비|vs\.?|와\s*.+\s*차이/,
    tools: ['query_dataset', 'run_sql'],
    note: '시군 비교 → 시군별 query_dataset 또는 run_sql',
  },
]

/**
 * 질문에서 의도 힌트를 추출한다. 매칭 없으면 null.
 */
export function detectIntentHints(question: string): IntentHint | null {
  const q = question.trim()
  if (!q) return null

  const keys: IntentHintKey[] = []
  const tools = new Set<string>()
  const notes: string[] = []

  for (const rule of RULES) {
    if (rule.re.test(q)) {
      keys.push(rule.key)
      rule.tools.forEach((t) => tools.add(t))
      notes.push(rule.note)
    }
  }

  if (keys.length === 0) return null

  return {
    keys,
    tools: Array.from(tools),
    note: notes.slice(0, 3).join(' / '),
  }
}

/**
 * 시스템 프롬프트에 붙일 한 줄 힌트 블록.
 */
export function formatIntentHintBlock(hint: IntentHint | null): string {
  if (!hint) return ''
  return (
    '\n\n## 이번 질문 도구 힌트 (규칙 기반)\n' +
    `- 추천 도구: ${hint.tools.join(', ')}\n` +
    `- 가이드: ${hint.note}\n` +
    '- 힌트와 충돌하면 컨텍스트·도구 결과를 우선하세요.\n'
  )
}
