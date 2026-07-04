# 온톨로지 타입드 스키마 (P2) — 설계 문서

- 작성일: 2026-07-05
- 상태: 사용자 승인 대기
- 선행 작업: P0(모노톤 디톡스), P1(초점 확장 탐색 모델) — 배포 완료
- 모델 참조: 온톨로지 방식의 통합 데이터 플랫폼의 Object Type / Property / Link Type 개념

## 1. 목표와 범위

### 목표
현재 `obj_type`은 3곳에서 각각 정의된 단순 문자열이고, 노드 속성(`props`)은
`키=값;키=값` 문자열이다. 이를 **선언적 Object Type 레지스트리 + 타입 인지형
속성 표시**로 승격해, 노드 클릭 시 해당 타입의 스키마(속성 이름·표시 타입)에
따라 정보를 렌더링하고, 관리자는 타입별 폼으로 속성을 편집할 수 있게 한다.

### 범위 (사용자 확정 사항)
| 결정 항목 | 확정 내용 |
|---|---|
| P2 범위 | 스키마 통합 + 표시까지만. 변이형 Action Type은 P3+ (기존 분석용 `scoreAction`은 무변경) |
| obj_type 통합 방식 | `ontology-schema.yaml`에 `object_types` 섹션 신설로 전체 통합 |
| 타입 시각 구분 | 회색톤 유지 + 타입별 아이콘 구분. 강조색 indigo(#6366F1)는 선택 상태에만 |
| 노출 대상 | 스키마 패널·타입드 편집 UI 모두 관리자 전용(center/admin, 기존 편집 탭 게이트 동일) |
| Link Type | 새 스키마 선언 없음. 기존 `rel` 문자열에 라벨만 붙여 문서화 |

### 범위 제외
- DB 스키마 변경 없음 (`props_jsonb` 컬럼은 현행 유지, 이번에 읽지 않음)
- API 응답 변경 없음 — 클라이언트가 기존 `propsToJsonb()`를 재사용해 파싱
  (`NodeProfile.tsx`가 이미 `node.props` 문자열을 클라이언트에서 받고 있음을 확인)
- `core.ts`의 그래프 생성 로직 무변경 (obj_type 리터럴 대입 그대로)
- 공개 포털 UI 변경 없음
- `date` 속성 타입 없음 — v1은 `number` | `string` 2종만 (현재 props에 표준 날짜 키 부재)

## 2. 현재 상태 (조사 완료)

- `obj_type` 3중 정의: (a) `lib/ontology/core.ts:364,383,396` 하드코딩
  리터럴(시군·청년인구·사업체), (b) `config/ontology-schema.yaml`
  `sample_domains` 13개 도메인의 `name`, (c) `facility_filters` 13개 문자열이
  `core.ts:238`에서 그대로 obj_type으로 사용.
- 프론트엔드는 `props_jsonb`·타입 스키마를 전혀 소비하지 않음.
  `NodeProfile.tsx:63` `parseProps(node.props)` 문자열 파싱,
  `DetailPanel.tsx:75-86` 편집 탭은 자유 텍스트 `Input`/`Textarea`.
- `lib/ontology/schema.ts`가 YAML을 로드·검증(수기 assert 패턴)하며 서버 전용
  (`fs.readFileSync`).
- `lib/ontology/props-jsonb.ts`의 `propsToJsonb(props: string)`은 순수 함수 —
  클라이언트 재사용 가능.

## 3. 설계

### 3.1 YAML — `object_types` 섹션 신설 (`config/ontology-schema.yaml`)

```yaml
object_types:
  시군:     { label: "시군",     icon: "map-pin" }
  청년인구: { label: "청년인구", icon: "users" }
  사업체:   { label: "사업체",   icon: "briefcase" }
  # facility_filters 13종 (청년센터·도서관·체육관·문화센터·복지관·공연장·
  # 청년공간·스포츠센터·문화회관·박물관·체육공원·복지센터·관광지)
  청년센터: { label: "청년센터", icon: "building" }
  # ... (나머지 12종 동일 형태, properties 생략 = 빈 배열)
  # sample_domains 13종 — properties는 metrics에서 자동 파생 (3.2)
  교통안전: { label: "교통안전", icon: "alert-triangle" }
  # ... (나머지 12종)
```

- `properties`는 선택 필드: `[{ key, label, type: number|string }]`.
- **자동 파생 규칙**: `object_types` 항목에 `properties`가 없고, 같은 이름
  (`name` 일치)의 `sample_domains` 도메인이 존재하면 로더가 해당 `metrics`를
  `{key, label, type: 'number'}`로 변환해 채운다. → 13개 도메인의 속성을 YAML에
  이중 기재하지 않아 드리프트 원천 차단.
- 시군·청년인구·사업체·시설 13종은 표준화된 props 키가 없어 `properties` 빈
  배열로 시작(추후 실데이터 확인 후 보강). 빈 배열이면 프론트는 기존 방식
  (전체 키-값 나열)으로 폴백.

### 3.2 스키마 로더 (`lib/ontology/schema.ts`)

- `validateSchema()`에 `object_types` 검증 블록 추가 — 기존
  `assertDomainConfig` 패턴과 동일한 수기 assert(`assertObjectTypeConfig`).
- 검증 후 3.1의 metrics→properties 자동 파생을 수행해 캐시에 저장.
- `object_types` 섹션 자체가 없으면 오류(신설 후 필수 섹션).

### 3.3 타입 정의 (`lib/ontology/types.ts`)

```ts
export type PropertyValueType = 'number' | 'string'
export interface PropertyConfig { key: string; label: string; type: PropertyValueType }
export interface ObjectTypeConfig { label: string; icon: string; properties: PropertyConfig[] }
// OntologySchemaConfig에 object_types: Record<string, ObjectTypeConfig> 추가
```

- **1번째 줄 주석의 금지어("Palantir급")를 "온톨로지 방식 통합 데이터 플랫폼용"
  으로 수정** (기존 규칙 위반 해소, 이 파일을 어차피 수정하므로 함께 처리).

### 3.4 스키마 클라이언트 전달

`getSchema()`는 서버 전용이므로 클라이언트 컴포넌트가 직접 호출 불가.
**그래프 데이터를 내려주는 기존 API 응답에 `objectTypes` 맵을 포함**시킨다
(추가 요청 없음, 노드 배열 대비 크기 미미). 정확한 라우트 파일은 구현 계획
단계에서 특정한다. 클라이언트는 응답의 `objectTypes`를 props로 하위 전달.

### 3.5 표시 — `components/ontology/NodeProfile.tsx`

- `propsToJsonb(node.props)`로 파싱한 값 + `objectTypes[node.obj_type]`의
  `properties`로 속성 테이블 렌더링:
  - 스키마에 선언된 속성: 선언 순서대로, `label` 표시, `number`는 우측 정렬 +
    천단위 콤마, `string`은 그대로.
  - 스키마에 없는 나머지 키: 기존 `propEntries` 방식으로 하단에 이어서 표시
    (정보 유실 없음).
- 헤더에 타입 아이콘 추가: 아이콘 문자열 → lucide-react 컴포넌트 **정적
  화이트리스트 맵**(신규 `components/ontology/type-icons.ts`). 미등록/오타
  아이콘은 기본 원형 도트 폴백 — 크래시·번들 비대화 방지.
- 색상은 기존 `getNodeTypeMeta` 회색톤 유지 (모노톤 표준 준수).
- 스키마 패널(속성 정의 목록 표시)은 관리자 전용 — 역할 게이트는 편집 탭과
  동일 조건 재사용.

### 3.6 편집 — `components/ontology/panels/DetailPanel.tsx` (관리자 전용)

- `objectTypes[obj_type].properties`가 비어있지 않으면: 속성별 타입 입력 폼
  (`number`→숫자 input, `string`→텍스트 input) + 스키마 외 키는 기존 Textarea에
  잔여분으로 표시.
- 비어있으면: 기존 자유 텍스트 Textarea 그대로 (폴백).
- **저장 직렬화**: 폼 값을 `키=값;키=값` 문자열로 재직렬화하는
  `jsonbToProps(obj): string` 신설(`lib/ontology/props-jsonb.ts`에 역함수로
  추가). 값에 `;` 또는 `=` 포함 시 저장 거부 + 인라인 오류 표시(이스케이프
  규칙 도입 대신 금지 — 기존 파서 무변경 원칙).
- 저장 API 페이로드(`props: string`)는 현행 유지 — 서버의 `withPropsJsonb()`가
  `props_jsonb` 동기화를 이미 수행.

### 3.7 Link Type 문서화

- 새 스키마 선언 없음. `object_types`와 별개로 YAML에 주석 수준의 `rel` 목록
  문서화만 추가(`sample_domains.*.relation` + core.ts 고정 rel). 코드 소비 없음.

## 4. 드리프트 방지 테스트

- **Jest 신규 테스트 1**: `core.ts`가 생성 가능한 obj_type 전체 집합(하드코딩
  3종 + `sample_domains[*].name` + `facility_filters[*]`) ⊆ `object_types` 키
  집합. YAML에서 타입 누락 시 CI 실패.
- **Jest 신규 테스트 2**: 스키마 로더 — `object_types` 검증(잘못된 type 값
  거부), metrics→properties 자동 파생 결과 확인.
- **Jest 신규 테스트 3**: `jsonbToProps` ↔ `propsToJsonb` 왕복 일치,
  `;`/`=` 포함 값 거부.

## 5. 검증 계획

1. `npx tsc --noEmit`
2. `npm run lint`
3. `npm test` (기존 + 신규 3종)
4. 기존 e2e (`__tests__/e2e/ontology.spec.ts`, `ontology-graph.spec.ts`) 회귀 확인
5. 배포 후 사용자 확인: Vercel URL에서 center 계정 로그인 → 온톨로지 탭 →
   노드 클릭 → 타입별 속성 표시·아이콘·편집 폼 확인
   (이 환경의 브라우저 자동화 제약으로 스크린샷 검증 불가 — P1과 동일)

## 6. 파일 변경 요약

| 파일 | 변경 |
|---|---|
| `config/ontology-schema.yaml` | `object_types` 섹션 신설 (29종) |
| `lib/ontology/schema.ts` | 검증 블록 + metrics→properties 파생 |
| `lib/ontology/types.ts` | ObjectTypeConfig 등 타입 추가, 1행 금지어 수정 |
| `lib/ontology/props-jsonb.ts` | `jsonbToProps` 역함수 추가 |
| 그래프 데이터 API 라우트 (1개) | 응답에 `objectTypes` 포함 |
| `components/ontology/type-icons.ts` | 신규 — 아이콘 화이트리스트 맵 |
| `components/ontology/NodeProfile.tsx` | 타입 인지형 속성 렌더링 + 아이콘 |
| `components/ontology/panels/DetailPanel.tsx` | 타입별 편집 폼 + 직렬화 |
| `__tests__/` | 신규 단위 테스트 3종 |

변경 없음: `core.ts` 로직, DB 마이그레이션, 공개 포털, `scoreAction`/`listActions`.
