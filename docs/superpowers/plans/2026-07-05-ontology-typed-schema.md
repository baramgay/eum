# 온톨로지 타입드 스키마 (P2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `obj_type`을 선언적 Object Type 레지스트리(`ontology-schema.yaml`의 `object_types`)로 통합하고, 노드 클릭 시 타입 스키마에 따라 속성을 렌더링하며, 관리자 편집 탭에 타입별 폼을 제공한다.

**Architecture:** DB·API 형태 변경 없음. YAML에 `object_types` 섹션을 신설하고 서버 전용 로더(`lib/ontology/schema.ts`)가 검증 + metrics→properties 자동 파생을 수행한다. 클라이언트는 기존 GET `/api/ontology` 그래프 응답에 스프레드된 `objectTypes` 맵을 받아 `NodeProfile`(표시)·`DetailPanel`(편집)에 하위 전달한다. props 파싱은 기존 순수 함수 `propsToJsonb`를 클라이언트에서 재사용하고, 편집 저장은 신설 역함수 `jsonbToProps`로 `키=값;키=값` 문자열로 재직렬화한다.

**Tech Stack:** Next.js 14 (App Router), TypeScript, js-yaml, Jest, lucide-react, Tailwind.

**설계 문서:** `docs/superpowers/specs/2026-07-05-ontology-typed-schema-design.md` (커밋 `e6dd458f`)

**작업 디렉터리:** `C:\업무\eum_platform` (브랜치: master)

**절대 준수 사항:**
- 코드·주석·문서 어디에도 "Palantir", "METIS", "Foundry" 등 특정 상용 제품명 금지 — "온톨로지 방식 통합 데이터 플랫폼"으로만 기술
- 한자·일본어 문자 금지 (모든 텍스트 순수 한글/영문)
- 모노톤 디자인: 회색톤 유지, 새 색상 추가 금지. indigo(#6366F1)는 선택 상태에만
- `lib/ontology/core.ts` 로직 무변경, DB 마이그레이션 없음, `scoreAction`/`listActions` 무변경

---

## File Structure

| 파일 | 변경 | 담당 Task |
|---|---|---|
| `lib/ontology/types.ts` | 타입 추가 + 1행 금지어 수정 + `OntologyGraphData.objectTypes?` | Task 1 |
| `lib/ontology/props-jsonb.ts` | `jsonbToProps` 역함수 추가 | Task 2 |
| `__tests__/lib/props-jsonb.test.ts` | 신규 — 왕복/거부 테스트 | Task 2 |
| `config/ontology-schema.yaml` | `object_types` 29종 신설 + Link Type 주석 문서화 | Task 3 |
| `lib/ontology/schema.ts` | `assertObjectTypeConfig` + 파생 + `validateSchema` export | Task 4 |
| `__tests__/lib/ontology-object-types.test.ts` | 신규 — 로더 검증·파생·드리프트 테스트 | Task 4 |
| `app/api/ontology/route.ts` | GET 응답에 `objectTypes` 포함 | Task 5 |
| `components/ontology/type-icons.ts` | 신규 — 아이콘 화이트리스트 맵 | Task 6 |
| `components/ontology/NodeProfile.tsx` | 타입 인지형 속성 렌더링 + 헤더 아이콘 | Task 7 |
| `components/ontology/panels/DetailPanel.tsx` | 타입별 편집 폼 + 직렬화 + prop 스레딩 | Task 8 |
| `components/ontology/tabs/GraphTab.tsx` | `objectTypes` prop 전달 (2곳) | Task 8 |
| `components/ontology/tabs/NodeListTab.tsx` | `objectTypes` prop 전달 (1곳) | Task 8 |

---

### Task 1: 타입 정의 추가 + 금지어 수정 (`lib/ontology/types.ts`)

**Files:**
- Modify: `lib/ontology/types.ts`

- [ ] **Step 1: 파일 1~4행 주석의 금지어 수정**

현재 1~4행:
```ts
/**
 * 온톨로지 Palantir급 고도화용 공유 타입
 * lib/ontology/* 및 components/ontology/*, app/api/ontology/* 에서 참조
 */
```
다음으로 교체:
```ts
/**
 * 온톨로지 방식 통합 데이터 플랫폼용 공유 타입
 * lib/ontology/* 및 components/ontology/*, app/api/ontology/* 에서 참조
 */
```

- [ ] **Step 2: Object Type 타입 3종 추가**

`DomainConfig` 인터페이스(164~169행) 바로 뒤, `OntologySchemaConfig`(171행 `/** YAML 스키마 전체 구조 */` 주석) 앞에 삽입:

```ts
/** Object Type 속성 값 타입 (v1: number/string 2종) */
export type PropertyValueType = 'number' | 'string'

/** Object Type 개별 속성 정의 */
export interface PropertyConfig {
  key: string
  label: string
  type: PropertyValueType
}

/** Object Type 정의 (object_types 항목) */
export interface ObjectTypeConfig {
  label: string
  icon: string
  /** 비어 있으면 프론트엔드는 기존 전체 키-값 나열로 폴백 */
  properties: PropertyConfig[]
}
```

- [ ] **Step 3: `OntologySchemaConfig`에 `object_types` 필드 추가**

기존:
```ts
/** YAML 스키마 전체 구조 */
export interface OntologySchemaConfig {
  facility_filter: string
  facility_filters: string[]
  sample_domains: Record<string, DomainConfig>
  actions: Record<string, OntologyActionConfig>
  keyword_mapping: Record<string, string[]>
}
```
교체:
```ts
/** YAML 스키마 전체 구조 */
export interface OntologySchemaConfig {
  facility_filter: string
  facility_filters: string[]
  sample_domains: Record<string, DomainConfig>
  actions: Record<string, OntologyActionConfig>
  keyword_mapping: Record<string, string[]>
  object_types: Record<string, ObjectTypeConfig>
}
```

- [ ] **Step 4: `OntologyGraphData`에 `objectTypes` 선택 필드 추가**

기존(11~15행):
```ts
/** 그래프 전체 데이터 */
export interface OntologyGraphData {
  nodes: OntologyNode[]
  edges: OntologyEdge[]
}
```
교체:
```ts
/** 그래프 전체 데이터 (objectTypes는 GET /api/ontology 응답에서 병합됨) */
export interface OntologyGraphData {
  nodes: OntologyNode[]
  edges: OntologyEdge[]
  objectTypes?: Record<string, ObjectTypeConfig>
}
```
주의: 이 시점에서 `ObjectTypeConfig`는 파일 하단(Step 2)에 정의되어 있어도 TypeScript 인터페이스는 호이스팅되므로 참조 가능하다.

- [ ] **Step 5: 타입 검사 통과 확인**

Run: `npx tsc --noEmit`
Expected: 오류 0건 (schema.ts는 아직 `object_types`를 반환하지 않지만, `validateSchema` 반환 객체에 필드가 빠지면 오류가 난다 — **오류가 나는 것이 정상이며 Task 4에서 해소된다.** 이 시점에는 `lib/ontology/schema.ts:131-137`의 return 객체에서 `스키마 오류` 발생. 커밋을 Task 4 이후로 미루지 말고, 임시 조치 없이 다음 Step 6으로 진행하되 tsc 오류가 `schema.ts` 1건뿐인지 확인한다.)

Run: `npx tsc --noEmit 2>&1 | grep -c "error TS"`
Expected: `1` (schema.ts의 object_types 누락 1건만)

- [ ] **Step 6: 커밋 보류 — Task 4와 함께 커밋**

`object_types`가 required 필드이므로 schema.ts 수정 전까지 빌드가 깨진다. **이 Task는 커밋하지 않고** Task 2(독립 파일)를 먼저 커밋한 뒤 Task 3~4 완료 시점에 함께 커밋한다.

---

### Task 2: `jsonbToProps` 역함수 + 왕복 테스트 (`lib/ontology/props-jsonb.ts`)

이 Task는 Task 1과 독립적이다(types.ts 미참조). Task 1의 tsc 오류와 무관하게 Jest는 통과한다.

**Files:**
- Modify: `lib/ontology/props-jsonb.ts`
- Test: `__tests__/lib/props-jsonb.test.ts` (신규)

- [ ] **Step 1: 실패하는 테스트 작성**

`__tests__/lib/props-jsonb.test.ts` 신규 생성:

```ts
import { propsToJsonb, jsonbToProps } from '@/lib/ontology/props-jsonb'

describe('propsToJsonb', () => {
  it('키=값;키=값 문자열을 객체로 파싱한다', () => {
    expect(propsToJsonb('pop=1234;name=창원시')).toEqual({ pop: 1234, name: '창원시' })
  })

  it('빈 문자열은 빈 객체를 반환한다', () => {
    expect(propsToJsonb('')).toEqual({})
  })

  it('숫자로 보이는 값은 number로 변환한다', () => {
    const out = propsToJsonb('a=3.14;b=abc;c=')
    expect(out).toEqual({ a: 3.14, b: 'abc', c: '' })
  })
})

describe('jsonbToProps', () => {
  it('객체를 키=값;키=값 문자열로 직렬화한다', () => {
    expect(jsonbToProps({ pop: 1234, name: '창원시' })).toBe('pop=1234;name=창원시')
  })

  it('빈 객체는 빈 문자열을 반환한다', () => {
    expect(jsonbToProps({})).toBe('')
  })

  it('propsToJsonb와 왕복 시 동일한 객체를 복원한다', () => {
    const original = { fatalities: 12, injuries: 340, note: '기준연도 2025' }
    expect(propsToJsonb(jsonbToProps(original))).toEqual(original)
  })

  it("값에 ';'가 포함되면 오류를 던진다", () => {
    expect(() => jsonbToProps({ a: 'x;y' })).toThrow(/';' 또는 '='/)
  })

  it("값에 '='가 포함되면 오류를 던진다", () => {
    expect(() => jsonbToProps({ a: 'x=y' })).toThrow(/';' 또는 '='/)
  })

  it("키에 ';' 또는 '='가 포함되면 오류를 던진다", () => {
    expect(() => jsonbToProps({ 'a=b': 1 })).toThrow()
    expect(() => jsonbToProps({ 'a;b': 1 })).toThrow()
  })

  it('null/undefined 값은 빈 문자열로 직렬화한다', () => {
    expect(jsonbToProps({ a: null, b: undefined })).toBe('a=;b=')
  })
})
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx jest __tests__/lib/props-jsonb.test.ts`
Expected: FAIL — `jsonbToProps`가 export되지 않음 (`is not a function` 또는 import 오류)

- [ ] **Step 3: `jsonbToProps` 구현**

`lib/ontology/props-jsonb.ts` 파일 끝(기존 `propsToJsonb` 함수 뒤)에 추가:

```ts
/**
 * JSONB 객체 → props 문자열 역변환 (`키=값;키=값`)
 * 키/값에 구분자(';', '=')가 포함되면 저장을 거부한다 —
 * 이스케이프 규칙을 도입하는 대신 금지해 기존 파서(propsToJsonb)를 무변경으로 유지한다.
 */
export function jsonbToProps(obj: Record<string, unknown>): string {
  const parts: string[] = []
  for (const [key, value] of Object.entries(obj)) {
    const v = value == null ? '' : String(value)
    if (key.includes(';') || key.includes('=') || v.includes(';') || v.includes('=')) {
      throw new Error(`속성 "${key}"의 키 또는 값에 ';' 또는 '='를 사용할 수 없습니다`)
    }
    parts.push(`${key}=${v}`)
  }
  return parts.join(';')
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx jest __tests__/lib/props-jsonb.test.ts`
Expected: PASS (10개 테스트 전부)

- [ ] **Step 5: 커밋**

```bash
git add lib/ontology/props-jsonb.ts __tests__/lib/props-jsonb.test.ts
git commit -m "feat(ontology): jsonbToProps 역직렬화 함수 추가 (구분자 포함 값 거부)"
```

---

### Task 3: YAML `object_types` 섹션 + Link Type 문서화 (`config/ontology-schema.yaml`)

**Files:**
- Modify: `config/ontology-schema.yaml`

- [ ] **Step 1: `object_types` 섹션 삽입**

`facility_filters` 목록(10~23행)과 `sample_domains` 주석(25행) 사이에 아래 블록을 그대로 삽입한다. 29종 = 하드코딩 3종 + 시설 13종 + 도메인 13종. 도메인 13종은 `properties`를 기재하지 않는다 — 로더가 같은 이름의 `sample_domains` 도메인 `metrics`에서 자동 파생한다(Task 4).

```yaml
# ── Object Type 레지스트리 ─────────────────────────────────────
# 온톨로지에 등장하는 모든 obj_type의 선언적 정의.
# - label: 표시 이름 / icon: components/ontology/type-icons.ts 화이트리스트 키
# - properties: [{ key, label, type: number|string }] — 생략 시 같은 이름의
#   sample_domains 도메인 metrics에서 자동 파생(로더), 도메인도 없으면 빈 배열.
# - core.ts가 생성 가능한 obj_type 전체가 여기에 있어야 한다 (Jest 드리프트 테스트로 강제).
object_types:
  # 하드코딩 3종 (lib/ontology/core.ts:364,383,396)
  시군:     { label: "시군",     icon: "map-pin" }
  청년인구: { label: "청년인구", icon: "users" }
  사업체:   { label: "사업체",   icon: "briefcase" }
  # 공공시설 13종 (facility_filters와 1:1)
  청년센터:   { label: "청년센터",   icon: "building" }
  도서관:     { label: "도서관",     icon: "library" }
  체육관:     { label: "체육관",     icon: "dumbbell" }
  문화센터:   { label: "문화센터",   icon: "palette" }
  복지관:     { label: "복지관",     icon: "heart-handshake" }
  공연장:     { label: "공연장",     icon: "theater" }
  청년공간:   { label: "청년공간",   icon: "sparkles" }
  스포츠센터: { label: "스포츠센터", icon: "dumbbell" }
  문화회관:   { label: "문화회관",   icon: "theater" }
  박물관:     { label: "박물관",     icon: "landmark" }
  체육공원:   { label: "체육공원",   icon: "trees" }
  복지센터:   { label: "복지센터",   icon: "heart-handshake" }
  관광지:     { label: "관광지",     icon: "mountain" }
  # 도메인 13종 (sample_domains[*].name과 1:1, properties는 metrics에서 자동 파생)
  교통안전:   { label: "교통안전",   icon: "alert-triangle" }
  상권:       { label: "상권",       icon: "store" }
  대기환경:   { label: "대기환경",   icon: "wind" }
  공공의료:   { label: "공공의료",   icon: "cross" }
  교육인프라: { label: "교육인프라", icon: "graduation-cap" }
  문화시설:   { label: "문화시설",   icon: "palette" }
  복지시설:   { label: "복지시설",   icon: "heart-handshake" }
  체육시설:   { label: "체육시설",   icon: "dumbbell" }
  대중교통:   { label: "대중교통",   icon: "bus" }
  주택:       { label: "주택",       icon: "home" }
  수질환경:   { label: "수질환경",   icon: "droplets" }
  공공안전:   { label: "공공안전",   icon: "shield" }
  관광:       { label: "관광",       icon: "mountain" }

# ── Link Type 문서화 (주석 전용, 코드 소비 없음) ────────────────
# core.ts 고정 rel: 보유시설(시군→시설), 청년규모(시군→청년인구), 산업기반(시군→사업체)
# sample_domains 파생 rel: 각 도메인의 relation 필드 참조
#   교통위험·상권규모·대기질·의료기반·교육기반·문화기반·복지기반·
#   체육기반·교통기반·주택기반·수질·안전기반·관광기반
```

- [ ] **Step 2: 기존 YAML 구조 테스트 회귀 확인**

Run: `npx jest __tests__/lib/ontology-schema.test.ts`
Expected: PASS (기존 테스트는 최상위 키 존재만 검사하므로 섹션 추가로 깨지지 않음)

- [ ] **Step 3: 커밋 보류 — Task 4와 함께 커밋** (로더 검증 전 YAML만 커밋하면 required 섹션 규칙과 어긋난 중간 상태가 남는다)

---

### Task 4: 스키마 로더 검증 + 파생 + 드리프트 테스트 (`lib/ontology/schema.ts`)

**Files:**
- Modify: `lib/ontology/schema.ts`
- Test: `__tests__/lib/ontology-object-types.test.ts` (신규)

- [ ] **Step 1: 실패하는 테스트 작성**

`__tests__/lib/ontology-object-types.test.ts` 신규 생성:

```ts
import { getSchema, resetSchemaCache, validateSchema } from '@/lib/ontology/schema'

/** validateSchema 단위 테스트용 최소 유효 스키마 */
function minimalRaw(): Record<string, unknown> {
  return {
    facility_filter: '청년센터',
    facility_filters: ['청년센터'],
    sample_domains: {
      traffic: {
        name: '교통안전',
        relation: '교통위험',
        metrics: [
          { key: 'fatalities', label: '사망', aggregate: 'sum' },
          { key: 'injuries', label: '부상', aggregate: 'sum' },
        ],
      },
    },
    actions: {},
    keyword_mapping: {},
    object_types: {
      시군: { label: '시군', icon: 'map-pin' },
      청년인구: { label: '청년인구', icon: 'users' },
      사업체: { label: '사업체', icon: 'briefcase' },
      청년센터: { label: '청년센터', icon: 'building' },
      교통안전: { label: '교통안전', icon: 'alert-triangle' },
    },
  }
}

describe('object_types 로더 검증', () => {
  it('object_types 섹션이 없으면 오류를 던진다', () => {
    const raw = minimalRaw()
    delete raw.object_types
    expect(() => validateSchema(raw)).toThrow(/object_types/)
  })

  it('잘못된 properties.type 값을 거부한다', () => {
    const raw = minimalRaw()
    ;(raw.object_types as Record<string, unknown>)['시군'] = {
      label: '시군',
      icon: 'map-pin',
      properties: [{ key: 'pop', label: '인구', type: 'date' }],
    }
    expect(() => validateSchema(raw)).toThrow(/number.*string|string.*number/)
  })

  it('label/icon 누락을 거부한다', () => {
    const raw = minimalRaw()
    ;(raw.object_types as Record<string, unknown>)['시군'] = { label: '시군' }
    expect(() => validateSchema(raw)).toThrow(/icon/)
  })

  it('metrics에서 properties를 자동 파생한다 (같은 이름 도메인)', () => {
    const schema = validateSchema(minimalRaw())
    expect(schema.object_types['교통안전'].properties).toEqual([
      { key: 'fatalities', label: '사망', type: 'number' },
      { key: 'injuries', label: '부상', type: 'number' },
    ])
  })

  it('명시된 properties가 있으면 파생하지 않는다', () => {
    const raw = minimalRaw()
    ;(raw.object_types as Record<string, unknown>)['교통안전'] = {
      label: '교통안전',
      icon: 'alert-triangle',
      properties: [{ key: 'custom', label: '커스텀', type: 'string' }],
    }
    const schema = validateSchema(raw)
    expect(schema.object_types['교통안전'].properties).toEqual([
      { key: 'custom', label: '커스텀', type: 'string' },
    ])
  })

  it('대응 도메인이 없으면 빈 배열로 둔다', () => {
    const schema = validateSchema(minimalRaw())
    expect(schema.object_types['청년센터'].properties).toEqual([])
  })
})

describe('obj_type 드리프트 방지 (실제 YAML 기준)', () => {
  it('core.ts가 생성 가능한 모든 obj_type이 object_types에 선언되어 있다', () => {
    resetSchemaCache()
    const schema = getSchema()
    // core.ts 하드코딩 3종(lib/ontology/core.ts:364,383,396) + 시설 + 도메인
    const producible = new Set<string>([
      '시군',
      '청년인구',
      '사업체',
      ...schema.facility_filters,
      ...Object.values(schema.sample_domains).map(d => d.name),
    ])
    const declared = new Set(Object.keys(schema.object_types))
    const missing = [...producible].filter(t => !declared.has(t))
    expect(missing).toEqual([])
  })

  it('실제 YAML의 도메인 13종은 metrics에서 파생된 number 속성을 가진다', () => {
    resetSchemaCache()
    const schema = getSchema()
    for (const domain of Object.values(schema.sample_domains)) {
      if (!domain.metrics?.length) continue
      const props = schema.object_types[domain.name].properties
      expect(props.map(p => p.key)).toEqual(domain.metrics.map(m => m.key))
      expect(props.every(p => p.type === 'number')).toBe(true)
    }
  })
})
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx jest __tests__/lib/ontology-object-types.test.ts`
Expected: FAIL — `validateSchema`가 export되지 않음

- [ ] **Step 3: schema.ts 수정**

(a) import에 타입 2종 추가 — 8행:
```ts
import type { OntologySchemaConfig, DomainConfig, DomainMetricConfig, ObjectTypeConfig, PropertyConfig } from './types'
```

(b) `assertDomainConfig` 함수(53~67행) 바로 뒤에 추가:
```ts
function assertObjectTypeConfig(v: unknown, key: string): ObjectTypeConfig {
  if (!isRecord(v)) {
    throw new Error(`스키마 오류: object_types.${key}는 객체여야 합니다`)
  }
  if (typeof v.label !== 'string') {
    throw new Error(`스키마 오류: object_types.${key}.label은 문자열이어야 합니다`)
  }
  if (typeof v.icon !== 'string') {
    throw new Error(`스키마 오류: object_types.${key}.icon은 문자열이어야 합니다`)
  }
  let properties: PropertyConfig[] = []
  if (v.properties !== undefined) {
    if (!Array.isArray(v.properties)) {
      throw new Error(`스키마 오류: object_types.${key}.properties는 배열이어야 합니다`)
    }
    properties = v.properties.map((p, i) => {
      const path = `object_types.${key}.properties[${i}]`
      if (!isRecord(p)) throw new Error(`스키마 오류: ${path}는 객체여야 합니다`)
      if (typeof p.key !== 'string') throw new Error(`스키마 오류: ${path}.key는 문자열이어야 합니다`)
      if (typeof p.label !== 'string') throw new Error(`스키마 오류: ${path}.label은 문자열이어야 합니다`)
      if (p.type !== 'number' && p.type !== 'string') {
        throw new Error(`스키마 오류: ${path}.type은 'number' 또는 'string'이어야 합니다`)
      }
      return { key: p.key, label: p.label, type: p.type }
    })
  }
  return { label: v.label, icon: v.icon, properties }
}
```

(c) `validateSchema`를 export로 변경하고(83행 `function validateSchema` → `export function validateSchema`), 함수 본문의 `keyword_mapping` 검증 블록(123~129행) 뒤·return 앞에 추가:
```ts
  if (!isRecord(raw.object_types)) {
    throw new Error('스키마 오류: object_types는 객체여야 합니다 (필수 섹션)')
  }
  const objectTypes: Record<string, ObjectTypeConfig> = {}
  for (const [key, value] of Object.entries(raw.object_types)) {
    objectTypes[key] = assertObjectTypeConfig(value, key)
  }
  // metrics → properties 자동 파생: properties가 비어 있고 같은 이름의
  // sample_domains 도메인에 metrics가 있으면 number 속성으로 채운다.
  const domainByName = new Map(
    Object.values(sampleDomains).map(d => [d.name, d] as const)
  )
  for (const [name, cfg] of Object.entries(objectTypes)) {
    if (cfg.properties.length > 0) continue
    const domain = domainByName.get(name)
    if (!domain?.metrics?.length) continue
    cfg.properties = domain.metrics.map(m => ({ key: m.key, label: m.label, type: 'number' as const }))
  }
```

(d) return 객체(131~137행)에 필드 추가:
```ts
  return {
    facility_filter: raw.facility_filter,
    facility_filters: assertStringArray(raw.facility_filters, 'facility_filters'),
    sample_domains: sampleDomains,
    actions,
    keyword_mapping: keywordMapping,
    object_types: objectTypes,
  }
```

주의: (a)에서 추가한 `DomainMetricConfig`는 기존 import에 이미 있음 — 최종 import는 `OntologySchemaConfig, DomainConfig, DomainMetricConfig, ObjectTypeConfig, PropertyConfig` 5종.

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx jest __tests__/lib/ontology-object-types.test.ts`
Expected: PASS (8개 테스트 전부)

- [ ] **Step 5: 타입 검사 + 기존 테스트 회귀**

Run: `npx tsc --noEmit`
Expected: 오류 0건 (Task 1의 잔여 오류 해소됨)

Run: `npx jest __tests__/lib/ontology-schema.test.ts __tests__/lib/ontology.test.ts __tests__/lib/ontology-build.test.ts`
Expected: PASS

- [ ] **Step 6: 커밋 (Task 1 + 3 + 4 일괄)**

```bash
git add lib/ontology/types.ts config/ontology-schema.yaml lib/ontology/schema.ts __tests__/lib/ontology-object-types.test.ts
git commit -m "feat(ontology): object_types 레지스트리 신설 - YAML 29종 + 로더 검증 + metrics 자동 파생 + 드리프트 테스트"
```

---

### Task 5: 그래프 API 응답에 `objectTypes` 포함 (`app/api/ontology/route.ts`)

**Files:**
- Modify: `app/api/ontology/route.ts`

- [ ] **Step 1: GET 핸들러 수정**

파일 전체(27행)에서 변경 2곳.

import 추가(3행 뒤):
```ts
import { getSchema } from '@/lib/ontology/schema'
```

GET의 마지막 return(25행) 교체 — `objectTypes`는 `unstable_cache` 내부가 아닌 라우트 레벨에서 병합해 캐시 페이로드 형태를 유지한다:
```ts
  const sgg = searchParams.get('sgg') ?? ''
  const graph = await getCachedGraph(sgg || undefined)
  return NextResponse.json({ ...graph, objectTypes: getSchema().object_types })
```

- [ ] **Step 2: 타입 검사 + 관련 API 테스트 회귀**

Run: `npx tsc --noEmit`
Expected: 오류 0건

Run: `npx jest __tests__/lib/api __tests__/api 2>nul || npx jest __tests__ --testPathPattern="api"`
Expected: PASS (기존 API 테스트가 응답의 추가 필드를 엄격 비교(`toEqual` 전체 객체)한다면 해당 단언에 `objectTypes: expect.any(Object)`를 추가해 수정한다)

- [ ] **Step 3: 커밋**

```bash
git add app/api/ontology/route.ts
git commit -m "feat(ontology): GET /api/ontology 응답에 objectTypes 레지스트리 병합"
```

---

### Task 6: 아이콘 화이트리스트 맵 (`components/ontology/type-icons.ts`)

**Files:**
- Create: `components/ontology/type-icons.ts`

- [ ] **Step 1: 파일 생성**

YAML의 icon 문자열 → lucide-react 컴포넌트 정적 맵. 동적 import 금지(번들 비대화·크래시 방지), 미등록 키는 기본 도트(Circle) 폴백.

```ts
/**
 * Object Type 아이콘 화이트리스트
 * ontology-schema.yaml object_types[*].icon 문자열을 lucide-react 컴포넌트로 매핑한다.
 * 정적 맵만 사용 — 미등록/오타 아이콘은 Circle(기본 도트)로 폴백한다.
 */
import {
  MapPin,
  Users,
  Briefcase,
  Building,
  Library,
  Dumbbell,
  Palette,
  HeartHandshake,
  Theater,
  Sparkles,
  Landmark,
  Trees,
  Mountain,
  AlertTriangle,
  Store,
  Wind,
  Cross,
  GraduationCap,
  Bus,
  Home,
  Droplets,
  Shield,
  Circle,
  type LucideIcon,
} from 'lucide-react'

const TYPE_ICONS: Record<string, LucideIcon> = {
  'map-pin': MapPin,
  users: Users,
  briefcase: Briefcase,
  building: Building,
  library: Library,
  dumbbell: Dumbbell,
  palette: Palette,
  'heart-handshake': HeartHandshake,
  theater: Theater,
  sparkles: Sparkles,
  landmark: Landmark,
  trees: Trees,
  mountain: Mountain,
  'alert-triangle': AlertTriangle,
  store: Store,
  wind: Wind,
  cross: Cross,
  'graduation-cap': GraduationCap,
  bus: Bus,
  home: Home,
  droplets: Droplets,
  shield: Shield,
}

/** icon 문자열에 대응하는 lucide 컴포넌트를 반환. 미등록이면 Circle 폴백 */
export function getTypeIcon(icon: string | undefined): LucideIcon {
  return (icon && TYPE_ICONS[icon]) || Circle
}
```

- [ ] **Step 2: 타입 검사**

Run: `npx tsc --noEmit`
Expected: 오류 0건

- [ ] **Step 3: 커밋**

```bash
git add components/ontology/type-icons.ts
git commit -m "feat(ontology): 타입 아이콘 화이트리스트 맵 추가 (미등록 아이콘 Circle 폴백)"
```

---

### Task 7: NodeProfile 타입 인지형 속성 렌더링 + 헤더 아이콘

**Files:**
- Modify: `components/ontology/NodeProfile.tsx`

- [ ] **Step 1: import + props 확장**

import 블록에 추가(7행 뒤):
```ts
import { propsToJsonb } from '@/lib/ontology/props-jsonb'
import { getTypeIcon } from './type-icons'
import type { ObjectTypeConfig } from '@/lib/ontology/types'
```

`NodeProfileProps` 인터페이스(19~28행)에 필드 추가:
```ts
interface NodeProfileProps {
  node: OntologyNode
  edges: OntologyEdge[]
  nodes?: OntologyNode[]
  relatedDatasets?: RelatedDataset[]
  relatedLoading?: boolean
  objectTypes?: Record<string, ObjectTypeConfig>
  onAiQuery?: (node: OntologyNode) => void
  onExploreNode?: (node: OntologyNode) => void
  onDatasetClick?: (dataset: RelatedDataset) => void
}
```

컴포넌트 시그니처(50~59행)에 `objectTypes` 추가:
```ts
export default function NodeProfile({
  node,
  edges,
  nodes,
  relatedDatasets = [],
  relatedLoading = false,
  objectTypes,
  onAiQuery,
  onExploreNode,
  onDatasetClick,
}: NodeProfileProps) {
```

- [ ] **Step 2: 타입 스키마 기반 속성 분리 계산**

기존 63~64행:
```ts
  const props = parseProps(node.props)
  const meta = getNodeTypeMeta(node.obj_type)
```
바로 뒤에 추가:
```ts
  const typeConfig = objectTypes?.[node.obj_type]
  const TypeIcon = getTypeIcon(typeConfig?.icon)
  const jsonbProps = useMemo(() => propsToJsonb(node.props ?? ''), [node.props])
  // 스키마에 선언된 속성: 선언 순서 유지, 실제 값이 있는 것만
  const declaredProps = (typeConfig?.properties ?? []).filter(p => jsonbProps[p.key] !== undefined)
  const declaredKeys = new Set(declaredProps.map(p => p.key))
```

기존 89행의 `propEntries` 필터에 선언 키 제외 조건 추가 — 기존:
```ts
  const propEntries = Object.entries(props).filter(([k]) => !['columns', 'schema', 'updated_at', 'last_built', '수집일', '기준일'].includes(k))
```
교체:
```ts
  const propEntries = Object.entries(props).filter(
    ([k]) => !['columns', 'schema', 'updated_at', 'last_built', '수집일', '기준일'].includes(k) && !declaredKeys.has(k)
  )
```

- [ ] **Step 3: 헤더에 타입 아이콘 추가**

기존 헤더(105~109행)의 색상 도트 div:
```tsx
        <div
          className="w-4 h-4 rounded-full ring-2 ring-gray-100 dark:ring-gray-700 flex-shrink-0 mt-1"
          style={{ backgroundColor: meta.color }}
        />
```
교체 — 도트 대신 회색톤 아이콘 배지(모노톤 표준, 새 색상 없음):
```tsx
        <div className="w-7 h-7 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center flex-shrink-0 mt-0.5">
          <TypeIcon className="w-4 h-4 text-gray-500 dark:text-gray-400" />
        </div>
```

- [ ] **Step 4: 타입 속성 테이블 추가**

기존 Props table 블록(161~177행)의 `{/* Props table */}` 주석 바로 앞에 삽입:
```tsx
      {/* Typed props (schema-declared, 선언 순서) */}
      {declaredProps.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
              {typeConfig?.label ?? node.obj_type} 속성
            </p>
            <Badge variant="gray" size="sm">{declaredProps.length}개</Badge>
          </div>
          <div className="space-y-1.5 bg-gray-50 dark:bg-gray-950 rounded-xl p-3 border border-gray-100 dark:border-gray-700">
            {declaredProps.map(p => {
              const value = jsonbProps[p.key]
              return (
                <div key={p.key} className="flex justify-between text-xs gap-3">
                  <span className="text-gray-500 dark:text-gray-400 flex-shrink-0">{p.label}</span>
                  <span className={`font-medium text-gray-700 dark:text-gray-300 break-words ${p.type === 'number' ? 'text-right tabular-nums' : 'text-right'}`}>
                    {p.type === 'number' && typeof value === 'number' ? value.toLocaleString() : String(value)}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
```
기존 Props table(잔여 키)은 그대로 유지 — `propEntries`가 이미 선언 키를 제외하므로 정보 유실도 중복도 없다. 스키마가 빈 배열이면 `declaredProps.length === 0` → 기존 전체 나열 폴백이 자연히 동작한다.

- [ ] **Step 5: 타입 검사 + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: 오류 0건 (meta.color가 더 이상 사용되지 않아도 `meta`는 Badge variant에 계속 사용되므로 unused 경고 없음)

- [ ] **Step 6: 커밋**

```bash
git add components/ontology/NodeProfile.tsx
git commit -m "feat(ontology): NodeProfile 타입 인지형 속성 렌더링 + 타입 아이콘 헤더"
```

---

### Task 8: DetailPanel 타입별 편집 폼 + objectTypes 스레딩

**Files:**
- Modify: `components/ontology/panels/DetailPanel.tsx`
- Modify: `components/ontology/tabs/GraphTab.tsx`
- Modify: `components/ontology/tabs/NodeListTab.tsx`

역할 게이트 참고: 편집 저장/삭제 권한은 `app/api/ontology/nodes/[id]/route.ts`의 `requireCenter`(center/admin)가 서버에서 강제한다. 타입별 편집 폼은 기존 편집 탭 내부에만 추가하므로 별도 클라이언트 게이트 변경은 없다.

- [ ] **Step 1: DetailPanel import + props 확장**

import 추가(9행 뒤):
```ts
import { propsToJsonb, jsonbToProps } from '@/lib/ontology/props-jsonb'
import type { ObjectTypeConfig } from '@/lib/ontology/types'
```

`DetailPanelProps`(11~26행)에 추가:
```ts
  objectTypes?: Record<string, ObjectTypeConfig>
```
컴포넌트 시그니처(55~70행) 인자 목록에 `objectTypes,` 추가 (`onNodeDeleted,` 뒤).

- [ ] **Step 2: 편집 탭 상태 확장**

기존 편집 탭 상태 블록(73~78행) 바로 뒤에 추가:
```ts
  /* ── 타입별 편집 폼 상태 ── */
  const typeProps = objectTypes?.[node.obj_type]?.properties ?? []
  const initialJsonb = useMemo(() => propsToJsonb(node.props ?? ''), [node.props])
  const [editValues, setEditValues] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    for (const p of typeProps) out[p.key] = initialJsonb[p.key] != null ? String(initialJsonb[p.key]) : ''
    return out
  })
  const [editExtra, setEditExtra] = useState(() => {
    const declared = new Set(typeProps.map(p => p.key))
    return Object.entries(initialJsonb)
      .filter(([k]) => !declared.has(k))
      .map(([k, v]) => `${k}=${v}`)
      .join(';')
  })
  const [editError, setEditError] = useState<string | null>(null)
```
(참고: `editLabel` 등 기존 상태와 동일하게 최초 마운트 시 1회 초기화하는 기존 패턴을 따른다.)

- [ ] **Step 3: handleSave에 직렬화 분기 추가**

기존 `handleSave`(80~97행)를 교체:
```ts
  const handleSave = async () => {
    setEditError(null)
    let propsString = editProps
    if (typeProps.length > 0) {
      try {
        const merged: Record<string, unknown> = {}
        for (const p of typeProps) {
          if (editValues[p.key] !== '' && editValues[p.key] !== undefined) merged[p.key] = editValues[p.key]
        }
        Object.assign(merged, propsToJsonb(editExtra))
        propsString = jsonbToProps(merged)
      } catch (e) {
        setEditError(e instanceof Error ? e.message : String(e))
        return
      }
    }
    setSaving(true)
    try {
      const res = await fetch(`/api/ontology/nodes/${encodeURIComponent(node.obj_id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: editLabel, obj_type: editObjType, props: propsString }),
      })
      if (!res.ok) { const d = await res.json(); throw new Error(d.error ?? '저장 실패') }
      const updated = await res.json()
      toast.success('저장되었습니다')
      onNodeUpdated?.(updated)
    } catch (e) {
      toast.error(String(e))
    } finally {
      setSaving(false)
    }
  }
```
주의: `editExtra`는 이미 `키=값;` 형식이므로 `propsToJsonb`로 파싱해 병합 — 선언 속성 값과 잔여 키가 하나의 문자열로 재직렬화된다. `editValues`에 `;`/`=`가 들어 있으면 `jsonbToProps`가 throw → 인라인 오류.

- [ ] **Step 4: 편집 탭 UI에 타입별 폼 분기**

기존 편집 탭의 속성(Props) Textarea 블록(268~278행):
```tsx
          <div>
            <label htmlFor="detail-edit-props" className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">속성 (Props)</label>
            <Textarea ... />
          </div>
```
전체를 다음으로 교체:
```tsx
          {typeProps.length > 0 ? (
            <div className="space-y-2">
              <p className="block text-xs font-medium text-gray-600 dark:text-gray-300">속성 ({objectTypes?.[node.obj_type]?.label ?? node.obj_type})</p>
              {typeProps.map(p => (
                <div key={p.key}>
                  <label htmlFor={`detail-edit-prop-${p.key}`} className="block text-[10px] text-gray-500 dark:text-gray-400 mb-0.5">
                    {p.label} <span className="font-mono text-gray-400">({p.key})</span>
                  </label>
                  <Input
                    id={`detail-edit-prop-${p.key}`}
                    type={p.type === 'number' ? 'number' : 'text'}
                    value={editValues[p.key] ?? ''}
                    onChange={e => setEditValues(prev => ({ ...prev, [p.key]: e.target.value }))}
                    className="w-full h-8 px-3 text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ))}
              <div>
                <label htmlFor="detail-edit-extra" className="block text-[10px] text-gray-500 dark:text-gray-400 mb-0.5">기타 속성 (key=value;key2=value2)</label>
                <Textarea
                  id="detail-edit-extra"
                  value={editExtra}
                  onChange={e => setEditExtra(e.target.value)}
                  rows={2}
                  placeholder="key=value;key2=value2"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
              {editError && <p className="text-xs text-red-600 dark:text-red-400">{editError}</p>}
            </div>
          ) : (
            <div>
              <label htmlFor="detail-edit-props" className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">속성 (Props)</label>
              <Textarea
                id="detail-edit-props"
                value={editProps}
                onChange={e => setEditProps(e.target.value)}
                rows={4}
                placeholder="key=value;key2=value2"
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>
          )}
```

- [ ] **Step 5: NodeProfile로 objectTypes 전달 (info/related 탭 2곳)**

DetailPanel 내부 `<NodeProfile ... />` 호출 2곳(182~193행 info 탭, 234~245행 related 탭) 각각에 prop 추가:
```tsx
          objectTypes={objectTypes}
```

- [ ] **Step 6: GraphTab / NodeListTab에서 objectTypes 전달**

`components/ontology/tabs/GraphTab.tsx` — `<DetailPanel` 2곳(134행, 152행) 각각에 추가:
```tsx
              objectTypes={graph?.objectTypes}
```

`components/ontology/tabs/NodeListTab.tsx` — `<DetailPanel`(449행)에 추가:
```tsx
              objectTypes={graph?.objectTypes}
```
(NodeListTab는 이미 `graph?.nodes`를 사용하므로 `graph`가 스코프에 있다. 만약 prop 이름이 다르면 같은 그래프 데이터 변수의 `.objectTypes`를 사용한다.)

- [ ] **Step 7: 타입 검사 + lint + 전체 단위 테스트**

Run: `npx tsc --noEmit && npm run lint && npx jest`
Expected: 전부 통과

- [ ] **Step 8: 커밋**

```bash
git add components/ontology/panels/DetailPanel.tsx components/ontology/tabs/GraphTab.tsx components/ontology/tabs/NodeListTab.tsx
git commit -m "feat(ontology): DetailPanel 타입별 편집 폼 + objectTypes 스레딩 (구분자 값 인라인 거부)"
```

---

### Task 9: 최종 검증 + e2e 회귀

**Files:** 없음 (검증 전용)

- [ ] **Step 1: 전체 정적 검사**

Run: `npx tsc --noEmit`
Expected: 오류 0건

Run: `npm run lint`
Expected: 오류 0건

- [ ] **Step 2: 전체 단위 테스트**

Run: `npx jest`
Expected: 전부 PASS (신규: props-jsonb 10개 + object-types 8개)

- [ ] **Step 3: 금지어 스캔**

Run (Git Bash): `grep -rn "Palantir\|팔란티어\|METIS\|Foundry" lib/ontology components/ontology config/ontology-schema.yaml app/api/ontology docs/superpowers/plans/2026-07-05-ontology-typed-schema.md || echo CLEAN`
Expected: `CLEAN` (types.ts 1행 수정 확인)

- [ ] **Step 4: e2e 회귀 (로컬 dev 서버 필요)**

Run: `npx playwright test __tests__/e2e/ontology.spec.ts __tests__/e2e/ontology-graph.spec.ts`
Expected: 기존 e2e 전부 PASS (UI 셀렉터 변경 없음 — 편집 탭 내부 폼 분기와 NodeProfile 속성 블록 추가뿐)

- [ ] **Step 5: 커밋 (수정 사항 발생 시에만) 후 배포·사용자 확인 안내**

빌드/배포는 사용자 지시에 따른다. 배포 후 확인 경로: Vercel URL 로그인(center 계정) → 온톨로지 탭 → 도메인 노드(예: 교통안전) 클릭 → 라벨·천단위 콤마 속성 표시 + 헤더 아이콘 확인 → 편집 탭 → 타입별 숫자 입력 폼 확인 → 값에 `;` 입력 시 인라인 오류 확인. (이 환경의 브라우저 자동화 제약으로 스크린샷 검증 불가 — 사용자 직접 확인.)
