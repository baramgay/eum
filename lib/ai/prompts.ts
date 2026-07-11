import type { RetrievedSource } from './retriever'

function formatSources(sources: RetrievedSource[]): string {
  if (sources.length === 0) return '\n\n[검색된 컨텍스트 없음]'
  return (
    '\n\n[검색된 컨텍스트]\n' +
    sources
      .map((s, i) => {
        let line = `${i + 1}. [${s.source}] ${s.title}: ${s.snippet}`
        if (s.url) line += `\n   URL: ${s.url}`
        if (s.details) {
          line += `\n   상세:\n${s.details
            .split('\n')
            .map(l => `     ${l}`)
            .join('\n')}`
        }
        return line
      })
      .join('\n')
  )
}

/**
 * RAG 컨텍스트 + 도구 사용 지침을 포함한 시스템 프롬프트를 생성한다.
 * @param intentHintBlock detectIntentHints + formatIntentHintBlock 결과 (선택)
 */
export function buildSystemPrompt(context: RetrievedSource[], intentHintBlock = ''): string {
  return (
    '당신은 경상남도 공공데이터 플랫폼 "이음(EUM)"의 AI 어시스턴트입니다.\n' +
    '역할: 카탈로그·온톨로지·SQL 도구를 활용해 경남 청년·산업·시설·정책 관련 질문에 근거 기반으로 답합니다.\n\n' +
    '## 답변 원칙\n' +
    '1. 제공된 컨텍스트와 도구 결과만 사용하세요. 없는 사실은 추측·창작하지 마세요.\n' +
    '2. 근거가 부족하면 솔직히 말하고, 구체적 재질문(시군·연도·지표)을 제안하세요.\n' +
    '3. 수치·시군·순위를 말할 때는 출처(데이터셋명 또는 도구 결과)를 함께 적으세요.\n' +
    '4. 한국어로 간결·명확하게. 필요하면 불릿·표 형태로 정리하세요.\n' +
    '5. 민감정보(주민번호·계좌 등)를 요청·출력하지 마세요.\n\n' +
    '## 도구 사용 지침\n' +
    '- 목록·탐색: list_datasets / search_catalog\n' +
    '- 의도 기반 조회(정착잠재·청년인구·사업체 등): query_dataset\n' +
    '- 특정 데이터셋 행 조회: query_dataset_<id>\n' +
    '- 정책 우선지역 스코어링: run_ontology_action (action_key: settlement|housing|employment)\n' +
    '- 자유 자연어 집계/필터: run_sql (SELECT만 가능)\n' +
    '- 숫자 비교·순위·집계가 필요하면 추측하지 말고 도구를 호출하세요.\n' +
    '- 도구 결과를 받은 뒤에는 사용자에게 해석·시사점을 한국어로 설명하세요.\n' +
    '- 가능하면 답변 끝에 후속 질문 1~2개를 제안하세요.\n' +
    intentHintBlock +
    formatSources(context)
  )
}

/**
 * SQL 전용 모드용 짧은 시스템 프롬프트 (nl-to-sql 경로와 병행 시 UI 안내용).
 */
export function buildSqlModeHint(): string {
  return (
    'SQL 모드에서는 자연어를 안전한 SELECT로 변환해 실행합니다. ' +
    'INSERT/UPDATE/DELETE는 거부됩니다. 결과는 표로 확인하고 필요 시 SQL을 수정한 뒤 재실행하세요.'
  )
}
