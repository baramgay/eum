/**
 * 온톨로지 props 문자열 → JSONB 변환
 * `키=값;키=값` 형태를 파싱해 JSONB 컬럼(props_jsonb)에 저장할 객체로 변환한다.
 * 숫자로 보이는 값은 number로, 그 외는 string으로 저장한다.
 */

export function propsToJsonb(props: string): Record<string, unknown> {
  if (!props) return {}
  const out: Record<string, unknown> = {}
  for (const kv of props.split(';')) {
    if (!kv) continue
    const i = kv.indexOf('=')
    const key = (i === -1 ? kv : kv.slice(0, i)).trim()
    const rawValue = i === -1 ? '' : kv.slice(i + 1).trim()
    if (!key) continue
    const num = Number(rawValue)
    out[key] = Number.isFinite(num) && rawValue !== '' ? num : rawValue
  }
  return out
}

/**
 * JSONB 객체 → props 문자열 역변환 (`키=값;키=값`)
 * 키/값에 구분자(';', '=')가 포함되면 저장을 거부한다 —
 * 이스케이프 규칙을 도입하는 대신 금지해 기존 파서(propsToJsonb)를 무변경으로 유지한다.
 */
export function jsonbToProps(obj: Record<string, unknown>): string {
  const parts: string[] = []
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'object' && value !== null) {
      throw new Error(`속성 "${key}"의 값은 객체 또는 배열을 지원하지 않습니다`)
    }
    const v = value == null ? '' : String(value)
    const trimmedKey = key.trim()
    const trimmedV = v.trim()
    if (
      trimmedKey.includes(';') ||
      trimmedKey.includes('=') ||
      trimmedV.includes(';') ||
      trimmedV.includes('=')
    ) {
      throw new Error(`속성 "${key}"의 키 또는 값에 ';' 또는 '='를 사용할 수 없습니다`)
    }
    parts.push(`${trimmedKey}=${trimmedV}`)
  }
  return parts.join(';')
}
