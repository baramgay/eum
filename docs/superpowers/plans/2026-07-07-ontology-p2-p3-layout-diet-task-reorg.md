# 온톨로지 그래프 P2·P3 — 레이아웃 다이어트 + 과업 지향 재구성 + 히트테스트 성능

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. 각 Task는 순서대로 실행하고, Task 완료마다 해당 검증 명령을 실행한 뒤 다음 Task로 진행한다.

## Goal

설계 지시서(`C:\업무\agents\wiki\notes\project\eum-ontology-viz-redesign-2026-07-04.md`)의 미구현 항목 3건을 완료한다.

1. **P2 레이아웃 다이어트**: 그래프 레이아웃 9종 → 3종(force·hierarchical·geo)으로 축소, 삭제 레이아웃의 죽은 코드 완전 제거, force 물리 파라미터 재조정, geo 레이아웃 선택 = Kakao 지도 오버레이 표시로 일원화(별도 지도 토글 제거).
2. **P3 과업 지향 재구성**: 탭 7개 → 5개(개요·그래프·분석·편집·계보). '노드 목록' 탭은 그래프 탭 좌측 패널로 흡수(목록 클릭 = 그래프 포커스 연동), '워크스페이스' 탭은 그래프 탭 상단의 저장/불러오기 팝오버 버튼으로 축소. 툴바 다이어트(상시 노출 최소화 + "표시 옵션" 드롭다운 수납). 우측 상세 패널의 중복 탭 제거.
3. **성능**: `getNodeAt`/`getEdgeAt`의 매 mousemove O(N)/O(E) 선형 탐색을 d3-quadtree 기반 공간 인덱스로 교체(노드 2천+ 시 hover 렉 방지).

**참고 — 이미 완료되어 이 계획에서 다루지 않는 것**: P0(색상 디톡스), P1(축약 뷰·에고 네트워크·검색 승격, `expandedSiguns`/`egoNodeId`/`GraphSearchBar` 모두 구현·배포됨), typed-schema, AI-Ready 체크리스트 8항목, AREAS 가중치. 이 항목들을 재구현하거나 재제안하지 말 것.

## 절대 준수 사항 (위반 시 작업 중단 후 수정)

1. **특정 상용 제품명 금지**: 코드·주석·문서·커밋 메시지 어디에도 "Palantir", "METIS", "Foundry" 등 특정 상용 제품명을 쓰지 않는다. 필요 시 "온톨로지 방식 통합 데이터 플랫폼"으로만 기술한다.
2. **한자·일본어 문자 금지**: 모든 텍스트(코드 문자열·주석·문서·커밋 메시지)는 순수 한글/영문/숫자만. 한자 코드포인트(예: U+6790) 및 일본어 문자 절대 금지.
3. **모노톤 디자인**: 회색톤 유지, 새 색상 추가 금지. indigo(#6366F1 계열)는 선택/강조 상태에만. 그라디언트·글로우 금지.
4. **범위 준수**: 이 계획에 명시된 변경만 수행. 관련 없는 리팩터링·기능 추가 금지.
5. **완료 판정은 배포 URL 기준**: 로컬 통과만으로 완료 선언 금지. Vercel 배포(`https://eum-sepia.vercel.app`) 확인까지가 완료다.

## 작업 디렉터리·환경

- 프로젝트 루트: `C:\업무\eum_platform` (Next.js 14 App Router + Supabase + Vercel, GitHub `baramgay/eum`)
- **모든 셸 호출은 작업 디렉터리가 `C:\Users\lhkau`로 초기화되므로 반드시 `cd "C:/업무/eum_platform" && ...` 접두 필수.**
- `package.json`에 `"d3": "^7.9.0"` 전체 패키지가 이미 있음 — quadtree는 `import { quadtree } from 'd3'`로 사용, **새 의존성 설치 불필요**.
- 브라우저 자동화(mcp__wmux__browser_*)는 이 환경에서 실제 페이지가 아닌 앱 셸을 대상으로 동작하는 확인된 제약이 있어 시각 검증 불가. 배포 후 사용자가 직접 확인한다(마지막 Task 참조).
- 배포 검증 로그인 계정: `center@test.eum` (비밀번호는 로컬 `test_accounts.txt`)

## Architecture

### 변경 파일 전체 목록

| 파일 | 변경 |
|---|---|
| `lib/ontology/types.ts` | `GraphLayoutType` 9종 → 3종 |
| `lib/ontology/layout-helpers.ts` | 4개 함수 삭제, `supportsLayout` 단순화 |
| `__tests__/lib/ontology/layout.test.ts` | 삭제 함수 테스트 제거, supportsLayout 기대 수정 |
| `components/ontology/OntologyGraph.tsx` | applyLayout 분기 삭제, import 정리, time축 그리기 삭제, showMap→layout==='geo' 일원화, force 재조정, quadtree 히트테스트 |
| `components/ontology/GraphToolbar.tsx` | 전면 재작성: 레이아웃 3종, 지도 버튼 삭제, "표시 옵션" 드롭다운 |
| `components/ontology/hooks/useOntologyWorkspace.ts` | loadSnapshot의 layout 무결성 검사(삭제된 레이아웃 값 → 'force') |
| `components/ontology/OntologyClient.tsx` | 탭 7→5, NodeListTab/WorkspaceTab 렌더 제거, 미사용 바인딩 정리 |
| `components/ontology/tabs/GraphTab.tsx` | 3열 구조(노드목록 패널 + 그래프 + 상세), 워크스페이스 팝오버 버튼 |
| `components/ontology/panels/NodeListPanel.tsx` | **신규** — 컴팩트 노드 목록 패널 |
| `components/ontology/panels/DetailPanel.tsx` | '관련' 탭 제거(정보 탭과 완전 중복) |
| `components/ontology/tabs/NodeListTab.tsx` | **파일 삭제** |
| `components/ontology/tabs/WorkspaceTab.tsx` | **파일 삭제** |
| `__tests__/e2e/ontology-graph.spec.ts` | 탭 단언 갱신, 신규 패널 테스트 |

### 변경하지 않는 것

- `public/workers/ontology-layout.worker.js` — 132행에서 `layout === 'force'`일 때만 계산하므로 레이아웃 삭제와 무관. 손대지 않는다.
- `components/ontology/tabs/LineageTab.tsx` — 자체 캔버스 DAG로 OntologyGraph·GraphLayoutType과 무의존이 확인됨. '계보' 탭은 유지되며 이 파일은 손대지 않는다.
- `components/ontology/WorkspacePanel.tsx` — 그대로 재사용(렌더 위치만 탭 → 팝오버로 이동).
- `components/ontology/GraphSearchBar.tsx`, `components/ontology/NodeProfile.tsx` — 변경 없음. NodeProfile은 이미 속성 표·이웃 분포·연결 데이터셋·"AI에게 묻기"를 첫 화면에 담고 있어 지시서의 "상세 패널 강화" 요건을 충족한다.
- `data-testid="ontology-graph-canvas"`, `graph-skeleton`, `graph-empty-state` — 유지.
- `components/ontology/tabs/AnalysisTab.tsx` — OntologyGraph에 layout을 그대로 전달하므로 타입 축소가 자동 반영된다. 손대지 않는다.

---

# Phase A — P2 레이아웃 다이어트 (타입·헬퍼·그래프 본체)

## Task A1: 테스트 먼저 수정 — layout.test.ts

**파일**: `__tests__/lib/ontology/layout.test.ts`

TDD 순서상 테스트를 먼저 목표 상태로 바꾼다(이 시점에는 실패하는 것이 정상).

1. 파일 상단 import(2~15행)에서 `radialToCartesian`, `computeCircularPositions`, `buildTimeAxis` 를 제거한다. `findRootNodeId`, `buildHierarchy`, `extractYear`, `computeClusterPositions`, `supportsLayout`, `buildGeoGrid` 등 나머지는 유지.
2. 다음 describe/test 블록을 통째로 삭제:
   - `radialToCartesian` 관련(28~48행 부근)
   - `computeCircularPositions` 관련(226~227행 부근의 해당 describe 전체)
   - `buildTimeAxis` 관련(277~289행 부근)
3. `supportsLayout` 테스트에서 `'time'` 레이아웃 케이스(253~254행 부근)를 삭제하고, 아래 형태만 남긴다(기존 geo 케이스는 유지):

```ts
describe('supportsLayout', () => {
  it('geo 레이아웃은 좌표 속성 노드가 있어야 지원한다', () => {
    const geoNodes = [{ obj_id: 'a', obj_type: '시군', label: 'A', props: 'lat=35.2;lng=128.6' }] as OntologyNode[]
    expect(supportsLayout('geo', geoNodes)).toBe(true)
    const noGeo = [{ obj_id: 'b', obj_type: '정책', label: 'B', props: '' }] as OntologyNode[]
    expect(supportsLayout('geo', noGeo)).toBe(false)
  })

  it('force와 hierarchical은 항상 지원한다', () => {
    const nodes = [{ obj_id: 'a', obj_type: '정책', label: 'A', props: '' }] as OntologyNode[]
    expect(supportsLayout('force', nodes)).toBe(true)
    expect(supportsLayout('hierarchical', nodes)).toBe(true)
  })
})
```

(기존 테스트 파일의 노드 생성 헬퍼가 있으면 그것을 재사용하고 위 인라인 캐스트는 그 스타일에 맞춘다.)

**검증**: `cd "C:/업무/eum_platform" && npx jest __tests__/lib/ontology/layout.test.ts 2>&1 | tail -5` — 이 시점에는 컴파일 오류 또는 실패가 나와도 된다(A2·A3 후 통과).

## Task A2: GraphLayoutType 9종 → 3종

**파일**: `lib/ontology/types.ts` 19행

```ts
/** 레이아웃 종류 */
export type GraphLayoutType = 'force' | 'hierarchical' | 'geo'
```

`WorkspaceSnapshot.layout?: GraphLayoutType`(34행)은 그대로 둔다(값 무결성은 Task A6에서 처리).

**검증**: 이 직후 `npx tsc --noEmit`은 삭제 레이아웃을 참조하는 파일들에서 오류가 나는 것이 정상. 오류 목록이 곧 A3~A5의 작업 목록과 일치하는지 확인만 하고 진행한다.

## Task A3: layout-helpers.ts 함수 삭제 + supportsLayout 단순화

**파일**: `lib/ontology/layout-helpers.ts`

1. 다음 4개 export 함수를 본문째 삭제(대략 행: radialToCartesian 15, computeCircularPositions 156, buildTimeAxis 315, computeLineageLayout 348):
   - `radialToCartesian`
   - `computeCircularPositions`
   - `buildTimeAxis`
   - `computeLineageLayout`
2. **유지(삭제 금지)**: `computeClusterPositions`(force 레이아웃의 시군 클러스터 중심 계산에 계속 사용), `computeClusterCenters`, `extractYear`(연도 필터), `findRootNodeId`·`buildHierarchy`(hierarchical), `buildGeoGrid`·`extractGeoCoord`(geo), `findParentSigun`, `bfsPath`, `normalizePositions`, `computeLodLevel` 등 LOD 헬퍼 전부.
3. `supportsLayout`(272행 부근)에서 `'time'` 분기를 제거하고 다음으로 교체:

```ts
/** 레이아웃별 지원 여부: geo는 좌표 속성 노드가 1개 이상 있어야 한다 */
export function supportsLayout(layout: GraphLayoutType, nodes: OntologyNode[]): boolean {
  if (layout === 'geo') return nodes.some(n => extractGeoCoord(n.props) !== null)
  return true
}
```

**검증**: `cd "C:/업무/eum_platform" && npx jest __tests__/lib/ontology/layout.test.ts 2>&1 | tail -5` → 전체 통과(`Tests: ... passed`). tsc는 아직 OntologyGraph 오류가 남는다.

## Task A4: OntologyGraph.tsx — 삭제 레이아웃 분기·import·time축 제거

**파일**: `components/ontology/OntologyGraph.tsx` (약 1685행)

1. **import 정리**(37~51행 부근): layout-helpers import 목록에서 `radialToCartesian`, `computeCircularPositions`, `buildTimeAxis`, `computeLineageLayout` 를 제거. `extractGeoCoord`가 import 목록에 없으면 추가(geo 분기와 Task A5에서 사용).
2. **applyLayout 함수**(838~964행 부근) 분기 삭제 — 남는 구조는 force(기본, 함수 앞부분의 workerPositions 경로) / `hierarchical` / `geo` 3개뿐이다:
   - `layout === 'cluster' || layout === 'galaxy'` 분기(863행 부근, `computeClusterPositions` 반경 85/130 호출) 전체 삭제
   - `layout === 'circular'` 분기(878행 부근) 전체 삭제
   - `layout === 'radial'` 분기(900~909행 부근) 전체 삭제
   - `layout === 'time'` 분기(940행 부근) 전체 삭제
   - `layout === 'lineage'` 분기(957행 부근) 전체 삭제
   - `hierarchical`(887행 부근)과 `geo` 분기는 그대로 유지
3. **drawFrame의 시간축 그리기 블록 삭제**: 492~493행 부근 `buildTimeAxis` 를 사용하는 조건 블록(`layout === 'time'`일 때 축·눈금 그리는 부분) 전체 삭제. `buildGeoGrid` 사용 블록(476행 부근)은 유지.
4. **레이아웃 폴백 단순화**(1026~1033행 부근):

```ts
let effectiveLayout = layout
if (layout === 'geo' && !supportsLayout(layout, viewNodes)) {
  console.warn('[OntologyGraph] geo 레이아웃 미지원 데이터 - force로 대체')
  effectiveLayout = 'force'
}
```

(기존 코드가 `layout === 'geo' || layout === 'time'` 이던 것을 geo 단독으로.)

**검증**:

```
cd "C:/업무/eum_platform" && grep -n "radialToCartesian\|computeCircularPositions\|buildTimeAxis\|computeLineageLayout" components lib -r
```

→ **출력 0줄**이어야 한다.

## Task A5: GraphToolbar — 레이아웃 3종 옵션 (최소 수정)

**파일**: `components/ontology/GraphToolbar.tsx`

이 Task에서는 타입 오류 해소를 위한 최소 수정만 한다(전면 재작성은 Phase D의 Task D4).

`LAYOUT_OPTIONS`(54~64행)를 다음으로 교체:

```ts
const LAYOUT_OPTIONS: { value: GraphLayoutType; label: string; title: string }[] = [
  { value: 'force',        label: '표준',   title: '물리 기반 자동 배치' },
  { value: 'hierarchical', label: '계층',   title: '상하 구조 트리 배치' },
  { value: 'geo',          label: '지도',   title: '실제 지리좌표 배치 + 지도 오버레이' },
]
```

**검증**: `cd "C:/업무/eum_platform" && npx tsc --noEmit` → 오류 0건 (이 시점에서 전체 타입 통과해야 한다. 남는 오류가 있으면 모두 삭제 레이아웃 잔재이므로 해당 위치를 같은 방식으로 정리).

## Task A6: 워크스페이스 스냅샷 layout 무결성 검사

**파일**: `components/ontology/hooks/useOntologyWorkspace.ts`

기존에 저장된 워크스페이스 스냅샷에는 삭제된 레이아웃 값('galaxy' 등)이 문자열로 남아 있을 수 있다. `loadSnapshot`(60행 부근)의 `if (snapshot.layout) setLayout(snapshot.layout)` 을 다음으로 교체:

```ts
const VALID_LAYOUTS: readonly GraphLayoutType[] = ['force', 'hierarchical', 'geo']
// (파일 상단 함수 밖 상수로 선언)

if (snapshot.layout) {
  setLayout(VALID_LAYOUTS.includes(snapshot.layout) ? snapshot.layout : 'force')
}
```

**검증**: `cd "C:/업무/eum_platform" && npx tsc --noEmit` → 오류 0건.

## Task A7: geo = 지도 일원화 (showMap 상태 제거)

**파일**: `components/ontology/OntologyGraph.tsx`, `components/ontology/GraphToolbar.tsx`

현재 지도 오버레이는 별도 `showMap` 토글로 켜고, geo 레이아웃은 좌표 산점 배치만 한다 — 기능 중복이다. geo 레이아웃 선택 = 지도 오버레이 표시로 합친다.

1. **OntologyGraph.tsx**:
   - 214행 부근 `const [showMap, setShowMap] = useState(false)` 삭제.
   - 그 자리에 파생값 추가(viewNodes 계산 이후 위치):

```ts
const geoNodeCount = useMemo(
  () => viewNodes.reduce((acc, n) => acc + (extractGeoCoord(n.props) !== null ? 1 : 0), 0),
  [viewNodes]
)
const showMap = layout === 'geo' && geoNodeCount > 0
```

   - GraphToolbar 렌더(1324~1352행 부근)에서 `showMap={showMap}` `onToggleMap={...}` props 전달 삭제.
   - Kakao 오버레이 렌더 블록(1568~1582행 부근, `{showMap && (<div className="absolute bottom-14 left-3 ...`)은 조건 변수명이 동일하므로 **수정 불필요** — 파생값 `showMap`이 그대로 흐른다. KakaoOntologyMap에 넘기는 `nodes={viewNodes} links={viewEdges}` 등 기존 배선 유지.
   - `setShowMap` 참조가 다른 곳에 남아 있으면 모두 삭제(grep으로 확인).
2. **GraphToolbar.tsx**:
   - props interface에서 `showMap?: boolean`, `onToggleMap?: () => void` 삭제, 구조분해에서도 삭제.
   - 지도 토글 버튼 블록(222~240행 부근, `<Map ...` 아이콘 Btn과 그 래퍼 span) 전체 삭제. `Map` 아이콘 import 제거.
   - `geoNodeCount` memo(100~103행)는 **유지**하고, 레이아웃 Select의 geo 옵션 비활성화에 사용:

```tsx
{LAYOUT_OPTIONS.map(o => (
  <option key={o.value} value={o.value} title={o.title} disabled={o.value === 'geo' && geoNodeCount === 0}>
    {o.label}
  </option>
))}
```

**검증**:

```
cd "C:/업무/eum_platform" && npx tsc --noEmit && grep -rn "showMap\|onToggleMap" components | grep -v "const showMap"
```

→ tsc 0건, grep은 OntologyGraph 내부 파생값 선언·사용부만 남는다(GraphToolbar에는 0건).

## Task A8: force 물리 파라미터 재조정

**파일**: `components/ontology/OntologyGraph.tsx` 1203~1254행 부근 (시뮬레이션 구성)

현재 charge -900/distanceMax 280이 클러스터력 0.06과 충돌해 노드가 밀집·진동한다. 다음 값으로 교체(지시서 권장 시작값):

1. `forceX(...).strength(0.06)` → `strength(0.08)` — clusterForceX
2. `forceY(...).strength(0.06)` → `strength(0.08)` — clusterForceY
3. `.force('charge', forceManyBody().strength(-900).distanceMax(280))` → `.force('charge', forceManyBody().strength(-400).distanceMax(400))`
4. collide 반경 함수의 마지막 `+ 4` → `+ 6` (padding +2):

```ts
.force('collide', forceCollide<SimNode>(d => {
  const base = d.obj_type === '시군' ? 18 : 9
  return base + Math.min((d.degree ?? 0) * 0.5, 5) + 6
}).iterations(3))
```

5. `linkDistance` 공식(`Math.min(180, Math.max(45, 700 / Math.sqrt(simNodes.length)))`)과 `forceCenter(...).strength(0.03)`, `alphaDecay(0.02)`는 **변경하지 않는다**. 비force 분기(1242~1254행 부근)도 변경하지 않는다.

**검증**: `cd "C:/업무/eum_platform" && npx tsc --noEmit` → 0건. 육안 판정(데모 4종 진입 3초 내 구조 판독)은 Phase E의 배포 후 사용자 확인 항목이다 — 파라미터가 부족하면 charge를 -400±100 범위에서만 미세조정한다.

---

# Phase B — 히트테스트 quadtree 교체

## Task B1: getNodeAt / getEdgeAt를 d3-quadtree로 교체

**파일**: `components/ontology/OntologyGraph.tsx`

현재 377~409행 부근의 `getNodeAt`(전 노드 `.find` 선형), `getEdgeAt`(전 링크 점-선분 거리 선형)은 mousemove마다 호출된다(호출부: 1073, 1078 드래그 / 1110, 1117 onMouseMove / 1133 onClick / 1171 onDblClick / 1189 onContextMenu). 함수 시그니처는 유지하므로 **호출부는 수정 불필요**.

1. d3 import에 `quadtree` 추가 (파일 상단의 기존 d3 import 구문에 병합):

```ts
import { quadtree, type Quadtree } from 'd3'
```

(기존 import가 `from 'd3'` 단일 구문이면 거기에 추가, `d3-force` 등 서브패키지 개별 import 스타일이면 `import { quadtree, type Quadtree } from 'd3'` 별도 줄 추가 — 전체 d3 패키지가 설치돼 있어 둘 다 동작한다.)

2. 컴포넌트 내부, `getNodeAt` 정의 직전에 공간 인덱스 캐시 추가:

```ts
/* ── 히트테스트 공간 인덱스 (노드 이동 시에만 재구축) ── */
const EDGE_SAMPLE_STEP = 24 // 엣지를 24px 간격 표본점으로 분해해 색인
interface EdgeSample { x: number; y: number; linkIndex: number }
const nodeQtRef = useRef<Quadtree<SimNode> | null>(null)
const edgeQtRef = useRef<Quadtree<EdgeSample> | null>(null)
const hitDirtyRef = useRef(true)

function rebuildHitIndex() {
  nodeQtRef.current = quadtree<SimNode>()
    .x(n => n.x ?? 0)
    .y(n => n.y ?? 0)
    .addAll(nodesRef.current)

  const samples: EdgeSample[] = []
  linksRef.current.forEach((l, i) => {
    const s = l.source as SimNode
    const t = l.target as SimNode
    const sx = s.x ?? 0, sy = s.y ?? 0, tx = t.x ?? 0, ty = t.y ?? 0
    const len = Math.hypot(tx - sx, ty - sy)
    const steps = Math.min(24, Math.max(1, Math.ceil(len / EDGE_SAMPLE_STEP)))
    for (let k = 0; k <= steps; k++) {
      const r = k / steps
      samples.push({ x: sx + (tx - sx) * r, y: sy + (ty - sy) * r, linkIndex: i })
    }
  })
  edgeQtRef.current = quadtree<EdgeSample>().x(p => p.x).y(p => p.y).addAll(samples)
  hitDirtyRef.current = false
}
```

주의: `nodesRef`/`linksRef`(또는 동등한 현재 노드·링크 배열 ref)는 기존 `getNodeAt`/`getEdgeAt`가 이미 읽고 있는 ref를 그대로 쓴다. 링크의 `source`/`target` 접근 방식(객체 vs id)은 **기존 getEdgeAt 코드가 쓰는 방식을 그대로 복사**한다.

3. `getNodeAt` 교체 — 기존 좌표 변환식·반경 계산식 유지:

```ts
function getNodeAt(ex: number, ey: number): SimNode | null {
  const { k, x, y } = transformRef.current
  const wx = (ex - x) / k
  const wy = (ey - y) / k
  if (hitDirtyRef.current || !nodeQtRef.current) rebuildHitIndex()
  // 최대 노드 반경(시군 18 + degree 보정 5) + 히트 여유 4 이상을 커버하는 탐색 반경
  const found = nodeQtRef.current!.find(wx, wy, 30)
  if (!found) return null
  const dx = (found.x ?? 0) - wx
  const dy = (found.y ?? 0) - wy
  const r = baseNodeRadius(found) + 4
  return dx * dx + dy * dy <= r * r ? found : null
}
```

4. `getEdgeAt` 교체 — 표본점으로 후보 엣지를 찾고, 기존 점-선분 정확 거리식으로 재검증:

```ts
function getEdgeAt(ex: number, ey: number): { rel: string; weight: number } | null {
  const { k, x, y } = transformRef.current
  const wx = (ex - x) / k
  const wy = (ey - y) / k
  if (hitDirtyRef.current || !edgeQtRef.current) rebuildHitIndex()
  const threshold = 8 / k
  const sample = edgeQtRef.current!.find(wx, wy, threshold + EDGE_SAMPLE_STEP / 2)
  if (!sample) return null
  const l = linksRef.current[sample.linkIndex]
  if (!l) return null
  // 점-선분 정확 거리 재검증 (기존 공식 그대로)
  const s = l.source as SimNode
  const t = l.target as SimNode
  const sx = s.x ?? 0, sy = s.y ?? 0, tx = t.x ?? 0, ty = t.y ?? 0
  const dx = tx - sx, dy = ty - sy
  const len2 = dx * dx + dy * dy
  const tt = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((wx - sx) * dx + (wy - sy) * dy) / len2))
  const px = sx + tt * dx, py = sy + tt * dy
  if (Math.hypot(wx - px, wy - py) >= threshold) return null
  return { rel: l.rel, weight: l.weight ?? 1 }
}
```

5. **무효화 지점** — 노드 좌표가 바뀌는 모든 곳에서 `hitDirtyRef.current = true` 를 추가:
   - 시뮬레이션 `.on('tick', ...)` 핸들러 안(시뮬레이션 구성부 1203~1254행 부근에서 tick 등록 위치를 찾는다)
   - `applyLayout` 함수가 좌표를 확정한 직후(함수 마지막)
   - 워커 결과 적용 지점(`runWorkerLayout` 결과로 positions를 노드에 반영하는 곳 — `useGraphState.ts` 250행 부근이 아니라 OntologyGraph 쪽 반영 지점이면 그곳; 반영이 useGraphState 내부에서 끝나고 이후 tick이 돌지 않는 경로가 있으면 해당 콜백에서 dirty 설정)
   - 노드 드래그 핸들러의 'drag' 이벤트(물리 정지 상태에서 드래그해도 갱신되도록)

   줌/팬은 world 좌표를 바꾸지 않으므로 무효화하지 않는다(재구축 비용 절약의 핵심).

**검증**:

```
cd "C:/업무/eum_platform" && npx tsc --noEmit && npm run lint 2>&1 | tail -3
```

→ 둘 다 0건. 기능 검증은 e2e(캔버스 클릭 → 노드 선택)와 배포 후 hover 확인으로 커버.

---

# Phase C — P3 탭 재구성 (7 → 5)

## Task C1: NodeListPanel 신규 컴포넌트

**파일 생성**: `components/ontology/panels/NodeListPanel.tsx`

'노드 목록' 탭(474행짜리 NodeListTab)의 핵심 기능만 컴팩트하게 옮긴 좌측 패널. 검색·유형 필터·연결수 정렬 목록·클릭 시 그래프 포커스(onSelect가 selectedNode를 갱신하면 OntologyGraph의 기존 selected 감시 effect가 fly-to를 자동 수행하므로 별도 포커스 코드 불필요).

```tsx
'use client'

import { useMemo, useState } from 'react'
import { Search, List } from 'lucide-react'
import { Card, Badge, Input } from '@/components/ui'
import type { OntologyNode, OntologyEdge } from '@/lib/ontology-utils'

interface NodeListPanelProps {
  nodes: OntologyNode[]
  edges: OntologyEdge[]
  selectedId: string | null
  onSelect: (node: OntologyNode) => void
}

const PAGE_SIZE = 60

export default function NodeListPanel({ nodes, edges, selectedId, onSelect }: NodeListPanelProps) {
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const [limit, setLimit] = useState(PAGE_SIZE)

  const degrees = useMemo(() => {
    const map = new Map<string, number>()
    for (const e of edges) {
      map.set(e.src, (map.get(e.src) ?? 0) + 1)
      map.set(e.dst, (map.get(e.dst) ?? 0) + 1)
    }
    return map
  }, [edges])

  const typeCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const n of nodes) map.set(n.obj_type, (map.get(n.obj_type) ?? 0) + 1)
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [nodes])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return nodes
      .filter(n => (typeFilter ? n.obj_type === typeFilter : true))
      .filter(n => (q ? n.label.toLowerCase().includes(q) || n.obj_id.toLowerCase().includes(q) : true))
      .sort((a, b) => (degrees.get(b.obj_id) ?? 0) - (degrees.get(a.obj_id) ?? 0))
  }, [nodes, search, typeFilter, degrees])

  return (
    <Card className="h-fit lg:sticky lg:top-4 space-y-3" data-testid="node-list-panel">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
          <List className="w-4 h-4 text-gray-400" /> 노드 목록
        </h3>
        <Badge variant="gray" size="sm">{filtered.length}개</Badge>
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <Input
          value={search}
          onChange={e => { setSearch(e.target.value); setLimit(PAGE_SIZE) }}
          placeholder="이름·ID 검색"
          className="w-full h-8 pl-8 pr-2 text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          aria-label="노드 목록 검색"
        />
      </div>

      <div className="flex flex-wrap gap-1">
        {typeCounts.map(([type, count]) => (
          <button
            key={type}
            onClick={() => { setTypeFilter(prev => (prev === type ? null : type)); setLimit(PAGE_SIZE) }}
            className={`text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
              typeFilter === type
                ? 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                : 'text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
            }`}
          >
            {type} {count}
          </button>
        ))}
      </div>

      <ul className="max-h-[440px] overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800 -mx-1">
        {filtered.slice(0, limit).map(n => (
          <li key={n.obj_id}>
            <button
              onClick={() => onSelect(n)}
              className={`w-full text-left px-2 py-1.5 rounded-md transition-colors ${
                selectedId === n.obj_id
                  ? 'bg-indigo-50 dark:bg-indigo-900/20'
                  : 'hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
            >
              <span className="block text-xs font-medium text-gray-800 dark:text-gray-200 truncate">{n.label}</span>
              <span className="block text-[10px] text-gray-400 dark:text-gray-500">
                {n.obj_type} · 연결 {degrees.get(n.obj_id) ?? 0}
              </span>
            </button>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="py-6 text-center text-xs text-gray-400 dark:text-gray-500">조건에 맞는 노드가 없습니다</li>
        )}
      </ul>

      {filtered.length > limit && (
        <button
          onClick={() => setLimit(v => v + PAGE_SIZE)}
          className="w-full py-1.5 text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 border border-gray-200 dark:border-gray-700 rounded-lg transition-colors"
        >
          더 보기 ({filtered.length - limit}개 남음)
        </button>
      )}
    </Card>
  )
}
```

주의: `OntologyEdge`의 필드명이 `src`/`dst`가 아닐 경우 `lib/ontology-utils.ts` 정의를 확인해 맞춘다(그래프 데이터는 전 코드베이스에서 `src`/`dst`/`rel`/`weight`를 쓴다).

**검증**: `cd "C:/업무/eum_platform" && npx tsc --noEmit` → 0건.

## Task C2: GraphTab 재구성 — 3열 + 워크스페이스 팝오버

**파일**: `components/ontology/tabs/GraphTab.tsx` — 전면 교체.

변경점: (1) `grid lg:grid-cols-4`로 좌측에 NodeListPanel 1열 추가, 그래프 2열, 상세 1열. (2) GraphSearchBar 우측에 "워크스페이스" 버튼 → 팝오버로 기존 WorkspacePanel 그대로 렌더. (3) 신규 props `workspaceSnapshot`/`onLoadSnapshot` 추가.

파일 전체를 다음으로 교체(기존 GraphSkeleton/DetailSkeleton과 분기 구조는 유지):

```tsx
'use client'

import { useEffect, useRef, useState } from 'react'
import { Network, FolderOpen } from 'lucide-react'
import { Card, EmptyState, Skeleton, Btn } from '@/components/ui'
import OntologyGraph from '../OntologyGraph'
import GraphSearchBar from '../GraphSearchBar'
import DetailPanel from '../panels/DetailPanel'
import NodeListPanel from '../panels/NodeListPanel'
import NodeKpiPanel from '../NodeKpiPanel'
import WorkspacePanel from '../WorkspacePanel'
import type { OntologyGraphData, GraphLayoutType, AnalyticsResult, WorkspaceSnapshot } from '@/lib/ontology/types'
import type { OntologyNode } from '@/lib/ontology-utils'
import type { RelatedDataset, ActionResult } from '../hooks/useOntologyData'
import type { ScenarioKey } from '@/lib/ontology/demo-graph-meta'

interface GraphTabProps {
  graph: OntologyGraphData | null
  loading: boolean
  selectedNode: OntologyNode | null
  onSelectNode: (node: OntologyNode | null) => void
  layout: GraphLayoutType
  onLayoutChange: (layout: GraphLayoutType) => void
  activeRels: string[]
  onAiQuery: (node: OntologyNode) => void
  onExploreNode: (node: OntologyNode) => void
  onDatasetClick: (dataset: RelatedDataset) => void
  relatedDatasets: RelatedDataset[]
  relatedLoading: boolean
  copiedId: boolean
  onCopyId: (id: string) => void
  actionResult: ActionResult | null
  analyticsResult: AnalyticsResult | null
  onBuildOntology: () => void
  activeScenario?: ScenarioKey | null
  onNodeUpdated?: (node: OntologyNode) => void
  onNodeDeleted?: (objId: string) => void
  workspaceSnapshot: WorkspaceSnapshot
  onLoadSnapshot: (snapshot: WorkspaceSnapshot) => void
}

function GraphSkeleton() {
  return (
    <div
      data-testid="graph-skeleton"
      className="bg-gray-100 dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 h-[400px] md:h-[600px] flex flex-col items-center justify-center animate-pulse"
    >
      <div className="w-16 h-16 rounded-full bg-gray-200 dark:bg-gray-700 mb-4" />
      <Skeleton className="h-4 w-32 mb-2" />
      <Skeleton className="h-3 w-48" />
    </div>
  )
}

function DetailSkeleton() {
  return (
    <Card className="space-y-4">
      <div className="flex items-start justify-between">
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-48" />
        </div>
        <Skeleton className="h-6 w-6 rounded-full" />
      </div>
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-20 w-full" />
    </Card>
  )
}

export default function GraphTab({
  graph,
  loading,
  selectedNode,
  onSelectNode,
  layout,
  onLayoutChange,
  activeRels,
  onAiQuery,
  onExploreNode,
  onDatasetClick,
  relatedDatasets,
  relatedLoading,
  copiedId,
  onCopyId,
  actionResult,
  analyticsResult,
  onBuildOntology,
  activeScenario,
  onNodeUpdated,
  onNodeDeleted,
  workspaceSnapshot,
  onLoadSnapshot,
}: GraphTabProps) {
  const [showWorkspace, setShowWorkspace] = useState(false)
  const workspaceRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (workspaceRef.current && !workspaceRef.current.contains(e.target as Node)) {
        setShowWorkspace(false)
      }
    }
    if (showWorkspace) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showWorkspace])

  return (
    <div className="grid lg:grid-cols-4 gap-5 items-start">
      <div className="lg:col-span-1 min-w-0 order-2 lg:order-1">
        <NodeListPanel
          nodes={graph?.nodes ?? []}
          edges={graph?.edges ?? []}
          selectedId={selectedNode?.obj_id ?? null}
          onSelect={onSelectNode}
        />
      </div>

      <div className="lg:col-span-2 min-w-0 order-1 lg:order-2">
        {loading ? (
          <GraphSkeleton />
        ) : !graph?.nodes?.length ? (
          <div data-testid="graph-empty-state">
            <EmptyState
              icon={<Network />}
              title="그래프 데이터 없음"
              description="온톨로지를 재구축하면 그래프가 생성됩니다."
              action={{ label: '온톨로지 재구축', onClick: onBuildOntology }}
            />
          </div>
        ) : (
          <>
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <GraphSearchBar
                  nodes={graph.nodes}
                  selectedNodeId={selectedNode?.obj_id ?? null}
                  onSelectNode={onSelectNode}
                />
              </div>
              <div ref={workspaceRef} className="relative flex-shrink-0">
                <Btn
                  onClick={() => setShowWorkspace(v => !v)}
                  variant="secondary"
                  size="sm"
                  title="현재 화면 상태 저장/불러오기"
                  aria-expanded={showWorkspace}
                >
                  <FolderOpen className="w-3.5 h-3.5" /> 워크스페이스
                </Btn>
                {showWorkspace && (
                  <div className="absolute right-0 top-10 z-50 w-[340px]" data-testid="workspace-popover">
                    <WorkspacePanel snapshot={workspaceSnapshot} onLoad={onLoadSnapshot} />
                  </div>
                )}
              </div>
            </div>
            <OntologyGraph
              nodes={graph.nodes}
              edges={graph.edges ?? []}
              width={900}
              height={600}
              selectedId={selectedNode?.obj_id ?? null}
              onSelect={onSelectNode}
              onDoubleClick={onAiQuery}
              layout={layout}
              onLayoutChange={onLayoutChange}
              relationFilter={activeRels}
              analysisResult={analyticsResult}
            />
          </>
        )}
      </div>

      <div className="lg:col-span-1 min-w-0 space-y-4 order-3">
        {selectedNode && activeScenario ? (
          <>
            <NodeKpiPanel
              node={selectedNode}
              scenarioKey={activeScenario}
              onClose={() => onSelectNode(null)}
            />
            <DetailPanel
              node={selectedNode}
              actionResult={actionResult}
              relatedDatasets={relatedDatasets}
              relatedLoading={relatedLoading}
              copiedId={copiedId}
              graphNodes={graph?.nodes ?? []}
              graphEdges={graph?.edges ?? []}
              onClose={() => onSelectNode(null)}
              onCopyId={onCopyId}
              onAiQuery={onAiQuery}
              onExploreNode={onExploreNode}
              onDatasetClick={onDatasetClick}
              onNodeUpdated={onNodeUpdated}
              onNodeDeleted={onNodeDeleted}
              objectTypes={graph?.objectTypes}
            />
          </>
        ) : selectedNode ? (
          <DetailPanel
            node={selectedNode}
            actionResult={actionResult}
            relatedDatasets={relatedDatasets}
            relatedLoading={relatedLoading}
            copiedId={copiedId}
            graphNodes={graph?.nodes ?? []}
            graphEdges={graph?.edges ?? []}
            onClose={() => onSelectNode(null)}
            onCopyId={onCopyId}
            onAiQuery={onAiQuery}
            onExploreNode={onExploreNode}
            onDatasetClick={onDatasetClick}
            onNodeUpdated={onNodeUpdated}
            onNodeDeleted={onNodeDeleted}
            objectTypes={graph?.objectTypes}
          />
        ) : relatedLoading ? (
          <DetailSkeleton />
        ) : (
          <Card className="text-center text-gray-400 dark:text-gray-300 py-10">
            <Network className="w-10 h-10 mx-auto mb-3 text-gray-300 dark:text-gray-200" />
            <p className="text-sm">그래프의 노드를 클릭하면<br />상세 정보와 연관 개체를 확인할 수 있습니다.</p>
            <p className="text-xs mt-2 text-gray-300 dark:text-gray-200">더블 클릭 시 AI 질의로 이동합니다.</p>
          </Card>
        )}
      </div>
    </div>
  )
}
```

주의: `Btn`이 `@/components/ui`에서 export되는지 기존 import 스타일로 확인(GraphToolbar가 이미 같은 경로에서 Btn을 쓰므로 동일).

**검증**: `cd "C:/업무/eum_platform" && npx tsc --noEmit` — 이 시점에는 OntologyClient가 GraphTab에 새 props를 아직 안 넘겨 오류 1~2건이 나는 것이 정상(C3에서 해소).

## Task C3: OntologyClient — 탭 5종으로 축소

**파일**: `components/ontology/OntologyClient.tsx`

1. **탭 타입·목록**(37~47행) 교체:

```ts
type Tab = '개요' | '그래프' | '분석' | '편집' | '계보'

const TABS: { key: Tab; label: string; icon: React.ElementType }[] = [
  { key: '개요', label: '개요', icon: Network },
  { key: '그래프', label: '그래프', icon: Target },
  { key: '분석', label: '분석', icon: Sparkles },
  { key: '편집', label: '편집', icon: Pencil },
  { key: '계보', label: '계보', icon: GitBranch },
]
```

2. **import 정리**: `List`, `Database` 아이콘 import 삭제. `NodeListTab`, `WorkspaceTab` import 삭제.
3. **시군 필터 조건**(257행): `{activeTab !== '노드 목록' && !activeScenario && (` → `{!activeScenario && (`.
4. **GraphTab 렌더**(333~356행)에 props 2개 추가:

```tsx
          onNodeUpdated={handleNodeUpdated}
          onNodeDeleted={handleNodeDeleted}
          workspaceSnapshot={workspace.buildSnapshot()}
          onLoadSnapshot={workspace.loadSnapshot}
        />
```

5. **NodeListTab 렌더 블록**(358~399행, `{activeTab === '노드 목록' && ...}`) 전체 삭제.
6. **WorkspaceTab 렌더 블록**(416~427행, `{activeTab === '워크스페이스' && ...}`) 전체 삭제. `sggName` 변수(198행)는 다른 사용처가 없으면 함께 삭제.
7. **useOntologyFilters 구조분해**(86~110행) 정리: NodeListTab 삭제로 이 컴포넌트에서 더 이상 안 쓰는 바인딩(`nodeSort`, `setNodeSort`, `showSearchDropdown`, `setShowSearchDropdown`, `searchInputRef`, `searchWrapRef`, `nodeTypes`, `typeCounts`, `filteredNodes`, `sortedFilteredNodes`, `searchSuggestions`, `resetFilters`, `selectAndSearch`, `toggleType`)을 구조분해에서 제거한다. **유지**: `nodeSearch`, `setNodeSearch`, `selectedNode`, `setSelectedNode`, `typeFilter`, `setTypeFilter`, `activeRels`, `setActiveRels`, `degrees`(OverviewTab 사용). 훅 호출 자체와 `useRecentSearches`의 `saveSearch`는 유지하되, `recentSearches`/`clearRecent`가 미사용이 되면 구조분해에서 제거.
8. **워크스페이스 훅의 setActiveTab**: `useOntologyWorkspace`에 넘기는 `setActiveTab`은 Tab 타입 축소 후에도 그대로 동작한다. 훅 내부가 `'워크스페이스'`나 `'노드 목록'` 리터럴을 참조하면(tsc 오류로 드러남) `'그래프'`로 교체.

**검증**:

```
cd "C:/업무/eum_platform" && npx tsc --noEmit && npm run lint 2>&1 | tail -3
```

→ 0건. lint가 미사용 변수를 지적하면 해당 구조분해 바인딩을 마저 제거.

## Task C4: 죽은 파일 삭제

```
cd "C:/업무/eum_platform" && git rm components/ontology/tabs/NodeListTab.tsx components/ontology/tabs/WorkspaceTab.tsx
```

**검증**:

```
cd "C:/업무/eum_platform" && npx tsc --noEmit && grep -rn "NodeListTab\|WorkspaceTab" components app lib __tests__ 2>/dev/null
```

→ tsc 0건, grep은 e2e 스펙 파일의 옛 단언만 남을 수 있다(C6에서 정리).

## Task C5: GraphToolbar 다이어트 — "표시 옵션" 드롭다운

**파일**: `components/ontology/GraphToolbar.tsx` — 전면 재작성.

상시 노출: 레이아웃 Select(3종) · 줌인/줌아웃/전체보기 · 전체화면 · PNG · 표시 옵션 버튼 · 도움말. "표시 옵션" 드롭다운에 수납: 물리 정지/재개 · 초기 위치 · 레이아웃 재계산 · 노드명/관계명 체크박스 · 연도 필터 · 관계 필터. props interface는 Task A7 반영 후 상태(showMap/onToggleMap 없음)에서 변경 없음.

파일 전체를 다음으로 교체:

```tsx
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  RotateCcw,
  Pause,
  Play,
  Maximize,
  Minimize,
  Camera,
  Move,
  ZoomIn,
  ZoomOut,
  RefreshCw,
  LayoutTemplate,
  SlidersHorizontal,
  HelpCircle,
} from 'lucide-react'
import { Btn, Input, Select } from '@/components/ui'
import type { GraphLayoutType } from '@/lib/ontology/types'
import type { OntologyNode } from '@/lib/ontology-utils'
import { extractGeoCoord } from '@/lib/ontology/layout-helpers'

export interface GraphToolbarProps {
  layout: GraphLayoutType
  onLayoutChange: (layout: GraphLayoutType) => void
  paused: boolean
  onTogglePhysics: () => void
  onReheat: () => void
  onFit: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onResetZoom: () => void
  fullscreen: boolean
  onToggleFullscreen: () => void
  exporting: boolean
  onExportPng: () => void
  activeRels: Set<string>
  relTypes: string[]
  edgeColors: Record<string, string>
  showNodeLabels: boolean
  onToggleNodeLabels: () => void
  showRelLabels: boolean
  onToggleRelLabels: () => void
  onToggleRel: (rel: string) => void
  nodes: OntologyNode[]
  years?: number[]
  yearFilter?: number | null
  onYearChange?: (year: number | null) => void
}

const LAYOUT_OPTIONS: { value: GraphLayoutType; label: string; title: string }[] = [
  { value: 'force',        label: '표준',   title: '물리 기반 자동 배치' },
  { value: 'hierarchical', label: '계층',   title: '상하 구조 트리 배치' },
  { value: 'geo',          label: '지도',   title: '실제 지리좌표 배치 + 지도 오버레이' },
]

export default function GraphToolbar({
  layout,
  onLayoutChange,
  paused,
  onTogglePhysics,
  onReheat,
  onFit,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  fullscreen,
  onToggleFullscreen,
  exporting,
  onExportPng,
  activeRels,
  relTypes,
  edgeColors,
  showNodeLabels,
  onToggleNodeLabels,
  showRelLabels,
  onToggleRelLabels,
  onToggleRel,
  nodes,
  years = [],
  yearFilter,
  onYearChange,
}: GraphToolbarProps) {
  const [showHelp, setShowHelp] = useState(false)
  const [showOptions, setShowOptions] = useState(false)
  const helpRef = useRef<HTMLDivElement>(null)
  const optionsRef = useRef<HTMLDivElement>(null)

  const geoNodeCount = useMemo(
    () => nodes.reduce((acc, n) => acc + (extractGeoCoord(n.props) !== null ? 1 : 0), 0),
    [nodes]
  )

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (helpRef.current && !helpRef.current.contains(e.target as Node)) setShowHelp(false)
      if (optionsRef.current && !optionsRef.current.contains(e.target as Node)) setShowOptions(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div className="flex flex-wrap items-center justify-between gap-2" data-testid="graph-toolbar">
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
          <LayoutTemplate className="w-3.5 h-3.5" /> 레이아웃
        </span>
        <Select
          value={layout}
          onChange={e => onLayoutChange(e.target.value as GraphLayoutType)}
          className="text-xs px-2 py-1 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-gray-900"
          aria-label="그래프 레이아웃 선택"
          title="레이아웃 방식을 선택합니다"
        >
          {LAYOUT_OPTIONS.map(o => (
            <option key={o.value} value={o.value} title={o.title} disabled={o.value === 'geo' && geoNodeCount === 0}>
              {o.label}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Btn onClick={onZoomIn} variant="secondary" size="sm" title="줌 인 (+)">
          <ZoomIn className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={onZoomOut} variant="secondary" size="sm" title="줌 아웃 (-)">
          <ZoomOut className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={onFit} variant="secondary" size="sm" title="화면 맞춤">
          <Move className="w-3.5 h-3.5" /> 전체 보기
        </Btn>
        <Btn onClick={onToggleFullscreen} variant="secondary" size="sm" title="전체화면">
          {fullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
        </Btn>
        <Btn onClick={onExportPng} loading={exporting} variant="secondary" size="sm" title="PNG 내보내기">
          <Camera className="w-3.5 h-3.5" /> PNG
        </Btn>

        {/* 표시 옵션 드롭다운 */}
        <div ref={optionsRef} className="relative">
          <Btn
            onClick={() => setShowOptions(v => !v)}
            variant={showOptions ? 'primary' : 'secondary'}
            size="sm"
            title="물리·라벨·필터 등 표시 옵션"
            aria-expanded={showOptions}
            data-testid="display-options-button"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> 표시 옵션
          </Btn>

          {showOptions && (
            <div
              className="absolute right-0 top-9 z-50 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl p-4 w-[300px] space-y-4"
              data-testid="display-options-popover"
            >
              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">물리 시뮬레이션</p>
                <div className="flex items-center gap-2">
                  <Btn onClick={onTogglePhysics} variant="secondary" size="sm" title="물리 시뮬레이션 켜기/끄기">
                    {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    {paused ? '재개' : '정지'}
                  </Btn>
                  <Btn onClick={onReheat} variant="secondary" size="sm" title="물리 기반 자동 재배치">
                    <RefreshCw className="w-3.5 h-3.5" /> 재배치
                  </Btn>
                  <Btn onClick={onResetZoom} variant="secondary" size="sm" title="초기 위치로 복귀">
                    <RotateCcw className="w-3.5 h-3.5" /> 초기화
                  </Btn>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">라벨</p>
                <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showNodeLabels}
                    onChange={onToggleNodeLabels}
                    className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                  />
                  노드명 표시
                </label>
                <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showRelLabels}
                    onChange={onToggleRelLabels}
                    className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                  />
                  관계명 표시
                </label>
              </div>

              {relTypes.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">관계 필터</p>
                  <div className="flex flex-wrap gap-1">
                    {relTypes.map(rel => (
                      <button
                        key={rel}
                        onClick={() => onToggleRel(rel)}
                        title={`관계 "${rel}" ${activeRels.has(rel) ? '숨기기' : '표시'}`}
                        className={`text-[11px] px-2 py-0.5 rounded-full border transition-colors ${
                          activeRels.has(rel)
                            ? 'text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600'
                            : 'text-gray-400 dark:text-gray-300 border-gray-200 dark:border-gray-700 line-through'
                        }`}
                        style={{ backgroundColor: activeRels.has(rel) ? `${edgeColors[rel]}33` : 'transparent' }}
                      >
                        {rel}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {years.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">연도 필터</p>
                  <div className="flex items-center gap-2">
                    <Input
                      type="range"
                      min={years[0]}
                      max={years[years.length - 1]}
                      step={1}
                      value={yearFilter ?? years[years.length - 1]}
                      onChange={e => onYearChange?.(Number(e.target.value))}
                      className="flex-1 accent-indigo-600"
                      aria-label="연도 필터"
                      title={`연도 필터: ${yearFilter ?? years[years.length - 1]}년`}
                    />
                    <span className="text-xs text-gray-600 dark:text-gray-300 w-10 text-right">
                      {yearFilter ?? '전체'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onYearChange?.(null)}
                      title="전체 연도 표시"
                      className={`text-[11px] px-2 py-0.5 rounded-full border ${
                        yearFilter === null
                          ? 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                          : 'text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
                      }`}
                    >
                      전체
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 도움말 */}
        <div ref={helpRef} className="relative">
          <button
            type="button"
            title="도움말"
            onClick={() => setShowHelp(v => !v)}
            className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-xs font-bold"
            aria-label="그래프 도움말"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>

          {showHelp && (
            <div className="absolute right-0 top-9 z-50 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl p-4 min-w-[280px]">
              <p className="text-xs font-semibold text-gray-700 dark:text-gray-200 mb-2">레이아웃 종류</p>
              <ul className="space-y-1 mb-3">
                {LAYOUT_OPTIONS.map(o => (
                  <li key={o.value} className="flex gap-2 text-xs text-gray-600 dark:text-gray-300">
                    <span className="font-medium text-gray-700 dark:text-gray-200 w-14 flex-shrink-0">{o.label}</span>
                    <span>{o.title}</span>
                  </li>
                ))}
              </ul>
              <div className="border-t border-gray-100 dark:border-gray-700 pt-2 space-y-1">
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  <span className="font-medium text-gray-700 dark:text-gray-200">표시 옵션:</span> 물리 시뮬레이션·라벨·관계/연도 필터를 조절합니다
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  <span className="font-medium text-gray-700 dark:text-gray-200">지도 레이아웃:</span> 좌표 속성(lat/lng) 노드가 있을 때 활성화되며 지도 오버레이가 함께 표시됩니다
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
```

주의: OntologyGraph 쪽 GraphToolbar 호출부(1324~1352행 부근)는 A7에서 showMap 관련 props를 지운 상태 그대로면 시그니처가 일치한다. `data-testid="graph-toolbar"` 신설은 기존 e2e 115~127행의 느슨한 locator(`[data-testid="graph-toolbar"], ...`)와 정합.

**검증**: `cd "C:/업무/eum_platform" && npx tsc --noEmit && npm run lint 2>&1 | tail -3` → 0건.

## Task C6: DetailPanel — 중복 '관련' 탭 제거

**파일**: `components/ontology/panels/DetailPanel.tsx`

'정보' 탭과 '관련' 탭이 완전히 동일한 `<NodeProfile ...>`을 렌더한다(239~251행 vs 292~304행). '관련' 탭을 제거한다.

1. 31행: `type Tab = 'info' | 'lineage' | 'edit'`
2. tabs 배열(183~188행)에서 `{ id: 'related', label: '관련', icon: <Link2 ...> }` 항목 삭제.
3. `{tab === 'related' && (...)}` 블록(292~304행) 전체 삭제.
4. `Link2` import 제거(5행).

**검증**: `cd "C:/업무/eum_platform" && npx tsc --noEmit` → 0건.

---

# Phase D — 테스트 정비

## Task D1: e2e 스펙 갱신

**파일**: `__tests__/e2e/ontology-graph.spec.ts`

1. **탭 목록 테스트**(15~22행) 교체:

```ts
test('온톨로지 탭이 모두 표시된다', async ({ page }) => {
  await expect(page.getByRole('button', { name: '개요' })).toBeVisible()
  await expect(page.getByRole('button', { name: '그래프', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '분석', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '편집' })).toBeVisible()
  await expect(page.getByRole('button', { name: '계보' })).toBeVisible()
})

test('제거된 탭(노드 목록·워크스페이스)이 표시되지 않는다', async ({ page }) => {
  await expect(page.getByRole('button', { name: '노드 목록' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '워크스페이스' }).and(page.locator('nav button'))).toHaveCount(0)
})
```

(두 번째 테스트의 `.and(...)` 필터는 그래프 탭 안의 새 '워크스페이스' 팝오버 버튼과 구분하기 위함이다. Playwright 버전이 `.and`를 지원하지 않으면 `page.locator('nav').getByRole('button', { name: '워크스페이스' })`로 작성.)

2. **'노드 목록 탭으로 전환' 테스트**(45~52행 부근) 를 다음으로 교체:

```ts
test('그래프 탭에 노드 목록 패널이 표시된다', async ({ page }) => {
  await page.getByRole('button', { name: '그래프', exact: true }).click()
  await page.waitForTimeout(1000)
  await expect(page.getByTestId('node-list-panel')).toBeVisible()
})
```

3. **'워크스페이스 탭으로 전환' 테스트**(78~85행 부근) 를 다음으로 교체:

```ts
test('그래프 탭에서 워크스페이스 팝오버를 열 수 있다', async ({ page }) => {
  await page.getByRole('button', { name: '그래프', exact: true }).click()
  await page.waitForTimeout(1000)
  const wsButton = page.getByRole('button', { name: '워크스페이스' })
  if (await wsButton.isVisible()) {
    await wsButton.click()
    await expect(page.getByTestId('workspace-popover')).toBeVisible()
  }
})
```

(그래프 데이터 없음 상태에서는 버튼이 렌더되지 않으므로 조건부 — 기존 스펙 파일의 데이터 유무 분기 스타일과 동일한 관대함을 유지한다.)

4. 62~67행 '시군 선택 드롭다운' 테스트와 115~127행 '레이아웃 변경' 테스트는 그대로 통과해야 한다(수정 금지, 실패 시 구현을 고친다).

**검증**:

```
cd "C:/업무/eum_platform" && npm test 2>&1 | tail -5
cd "C:/업무/eum_platform" && npx playwright test __tests__/e2e/ontology.spec.ts __tests__/e2e/ontology-graph.spec.ts 2>&1 | tail -10
```

→ jest 전체 통과, playwright 전체 통과(`N passed`). playwright는 dev 서버 자동 기동 설정(playwright.config)을 따른다 — 실패 시 `npm run build` 오류 여부부터 확인.

---

# Phase E — 통합 검증·배포

## Task E1: 잔존 참조 최종 스캔

```
cd "C:/업무/eum_platform" && grep -rn "'galaxy'\|'circular'\|'radial'\|'cluster'\|'time'\|'lineage'" components lib __tests__ --include="*.ts" --include="*.tsx"
```

기대: **레이아웃 문자열 리터럴로서의 매치 0건**. 허용되는 매치: 없음(`computeClusterPositions` 같은 식별자는 따옴표가 없어 걸리지 않는다). 걸리는 것이 있으면 삭제 누락이므로 정리 후 재실행.

```
cd "C:/업무/eum_platform" && npx tsc --noEmit && npm run lint && npm test 2>&1 | tail -3
```

→ 모두 0건/통과.

## Task E2: 커밋·푸시·배포

1. 원격 선동기화(공유 레포 충돌 방지 규칙):

```
cd "C:/업무/eum_platform" && git fetch origin && git log HEAD..origin/master --oneline
```

출력이 있으면 `git merge origin/master` 후 충돌 해소, 없으면 진행. (기본 브랜치명이 `main`이면 그에 맞춘다 — `git branch -r`로 확인.)

2. 커밋(하나로):

```
cd "C:/업무/eum_platform" && git add -A && git commit -m "refactor(ontology): 레이아웃 3종 축소·탭 5종 재구성·quadtree 히트테스트

- GraphLayoutType 9종에서 force/hierarchical/geo 3종으로 축소, 죽은 코드 제거
- geo 레이아웃 선택 시 지도 오버레이 자동 표시 (별도 토글 제거)
- force 물리 재조정: charge -400/distanceMax 400, cluster 0.08, collide +6
- getNodeAt/getEdgeAt를 d3-quadtree 공간 인덱스로 교체
- 탭 7종에서 5종: 노드 목록은 그래프 탭 좌측 패널로, 워크스페이스는 팝오버로
- 툴바 다이어트: 물리/라벨/필터를 표시 옵션 드롭다운에 수납
- 상세 패널 중복 관련 탭 제거" && git push origin master
```

3. Vercel 자동 배포 완료 대기 후(푸시 기준 2~4분) 배포 확인:

```
curl -s -o /dev/null -w "%{http_code}" https://eum-sepia.vercel.app
```

→ `200`. 배포 실패 시 Vercel 빌드 로그 확인(`npx vercel logs` 또는 대시보드).

## Task E3: 배포 URL 검증 (완료 판정 기준)

이 환경의 브라우저 자동화는 실제 페이지 콘텐츠 검증이 불가능하므로, 아래 체크리스트를 사용자에게 전달하고 확인을 요청한다(계정: `center@test.eum`, 비밀번호는 로컬 `test_accounts.txt`).

지시서 검증 기준:

1. **데모 시나리오 4종** 각각에서 그래프 진입 3초 안에 전체 구조가 읽히는가 (force 재조정 효과 — 노드 뭉침·진동 없음). 미달 시 charge를 -400±100에서 조정해 재배포.
2. 노드 선택 → 우측 상세 패널에서 관련 데이터셋 도달이 **2클릭 이내**인가 (노드 클릭 1 + 데이터셋 클릭 1).
3. 레이아웃 선택지가 표준·계층·지도 3종뿐이고, **지도 선택 시 Kakao 지도 오버레이가 자동 표시**되는가.
4. 탭이 개요·그래프·분석·편집·계보 5종이고, 그래프 탭 좌측 노드 목록에서 **클릭 시 그래프가 해당 노드로 이동**하는가.
5. 툴바 "표시 옵션"에서 물리 정지/재개·라벨·관계/연도 필터가 동작하는가.
6. 워크스페이스 팝오버에서 저장/불러오기가 동작하고, **구버전 스냅샷(삭제된 레이아웃 저장분) 불러오기 시 오류 없이 표준 레이아웃으로 열리는가**.
7. 노드 2천+ 그래프(전체 시군)에서 마우스 hover가 끊기지 않는가 (quadtree 효과).
8. 다크/라이트 양쪽 모두 확인.

---

## 자체 검토 노트 (실행 워커 참고)

- **워커 파일**: `public/workers/ontology-layout.worker.js`는 force 전용이라 무변경 — 삭제 레이아웃 grep에 이 파일이 걸리면 오탐이므로 제외.
- **stats 박스**: OntologyGraph 1396~1404행 부근의 `레이아웃: {layout}` 표기는 3종 값만 흐르므로 무변경.
- **하단 선택 노드 속성 패널**(OntologyGraph 1643~1682행 부근)은 우측 DetailPanel과 일부 중복이지만 지시서 범위 밖 — 손대지 않는다.
- **행 번호는 참고값**: 이 계획의 행 번호는 2026-07-07 기준이다. 편집 전 반드시 해당 파일을 Read로 열어 실제 위치를 확인하고 앵커(함수명·문자열)로 찾는다.
- P1 산출물(`expandedSiguns`, `egoNodeId`, `buildCollapsedView`, `GraphSearchBar`, 컨텍스트 메뉴 "이 노드만 보기")은 절대 건드리지 않는다.
