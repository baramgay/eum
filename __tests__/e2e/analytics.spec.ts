import { test, expect, type Page } from '@playwright/test'
import { login, CENTER_EMAIL, CENTER_PASSWORD } from './helpers/auth'

// ────────────────────────────────────────────
// 테스트용 CSV 생성 (결정적 데이터 — 카탈로그 시드 의존 없음)
//   month      : 날짜 문자열(명목) — STL 날짜 컬럼
//   sales      : 추세 + 계절성 시계열(연속) — STL 값 변수
//   score_a/b  : 대응 쌍 점수(연속) — Wilcoxon, t-검정/ANOVA 종속변수
//   age/income : 연속 — 회귀 예측변수, PCA
//   grp2       : 2레벨 집단(명목) — 생존분석 집단
//   grp3       : 3레벨 집단(명목) — t-검정/Mann-Whitney/ANOVA 레벨 UI 회귀 검증
//   event_flag : 0/1(연속 추론) — 로지스틱 종속, 생존 이벤트
//   duration   : 연속 — 생존 기간
// ────────────────────────────────────────────

function buildCsvBuffer(): Buffer {
  const header = 'month,sales,score_a,score_b,age,income,grp2,grp3,event_flag,duration'
  const lines = [header]
  for (let i = 0; i < 48; i++) {
    const year = 2021 + Math.floor(i / 12)
    const mm = String((i % 12) + 1).padStart(2, '0')
    const month = `${year}-${mm}`
    const sales = (100 + i * 2 + 30 * Math.sin((2 * Math.PI * (i % 12)) / 12) + (i % 5)).toFixed(2)
    const scoreA = 50 + 10 * Math.sin(i * 1.7) + (i % 7)
    const scoreB = scoreA + 3 + 4 * Math.cos(i * 2.3)
    const age = 20 + ((i * 7) % 45)
    const income = (2000 + age * 35 + 400 * Math.sin(i * 0.9)).toFixed(2)
    const grp2 = i % 2 === 0 ? 'A' : 'B'
    const grp3 = ['G1', 'G2', 'G3'][i % 3]
    const eventFlag = (i * 13) % 10 < 6 ? 1 : 0
    const duration = (5 + ((i * 11) % 40) + (i % 4)).toFixed(1)
    lines.push([month, sales, scoreA.toFixed(2), scoreB.toFixed(2), age, income, grp2, grp3, eventFlag, duration].join(','))
  }
  return Buffer.from(lines.join('\n'), 'utf-8')
}

const CSV_FILE_NAME = 'e2e-analytics.csv'

// ────────────────────────────────────────────
// 헬퍼
// ────────────────────────────────────────────

async function uploadCsv(page: Page) {
  await expect(page.getByText('분석할 데이터를 로드하세요')).toBeVisible({ timeout: 15000 })
  await page.locator('input[type="file"]').setInputFiles({
    name: CSV_FILE_NAME,
    mimeType: 'text/csv',
    buffer: buildCsvBuffer(),
  })
  // 세션 생성 완료 대기 (좌측 패널 세션 카드)
  await expect(page.getByText('로드된 데이터')).toBeVisible({ timeout: 30000 })
}

async function selectAnalysis(page: Page, menuName: RegExp) {
  await page.getByRole('button', { name: menuName }).click()
}

// 변수 슬롯(라벨 p의 부모 컨테이너) 안에서 변수 버튼 클릭
async function assignVariable(page: Page, slotLabel: string, colName: string) {
  const slot = page.locator('p', { hasText: slotLabel }).first().locator('..')
  await slot.getByRole('button', { name: new RegExp(`${colName}$`) }).first().click()
}

// 특정 변수의 레벨 선택 컨테이너
function levelSelector(page: Page, varName: string) {
  return page.getByText(`${varName} 레벨 선택`).locator('../..')
}

function runButton(page: Page) {
  return page.getByRole('button', { name: '분석 실행' })
}

async function runAndExpectResult(page: Page, resultTitle: RegExp | string) {
  const btn = runButton(page)
  await expect(btn).toBeEnabled()
  await btn.click()
  // 결과 카드 제목(h3) + 결과 테이블 렌더 확인 (수치 검증은 골든 테스트 몫)
  await expect(page.getByRole('heading', { level: 3, name: resultTitle })).toBeVisible({ timeout: 30000 })
  await expect(page.locator('table').first()).toBeVisible()
}

// ────────────────────────────────────────────
// 스펙
// ────────────────────────────────────────────

test.describe('분석 탭 — 고급 분석 9종', () => {
  test.beforeEach(async ({ page }) => {
    test.slow() // 로그인 + 업로드 + 분석 실행 왕복으로 기본 타임아웃 상향
    await login(page, CENTER_EMAIL, CENTER_PASSWORD)
    await page.goto('/analytics')
    await page.waitForLoadState('domcontentloaded')
    await uploadCsv(page)
  })

  test('Wilcoxon 부호순위 검정을 실행하고 결과를 확인한다', async ({ page }) => {
    await selectAnalysis(page, /Wilcoxon Signed-Rank 검정/)
    await assignVariable(page, '첫 번째 변수', 'score_a')
    await assignVariable(page, '두 번째 변수', 'score_b')
    await runAndExpectResult(page, 'Wilcoxon Signed-Rank 검정')
    await expect(page.getByText('Wilcoxon Signed-Rank 검정 결과')).toBeVisible()
  })

  test('선형 회귀분석을 실행하고 결과를 확인한다', async ({ page }) => {
    await selectAnalysis(page, /선형 회귀분석/)
    await assignVariable(page, '종속 변수', 'score_a')
    await assignVariable(page, '예측 변수', 'age')
    await assignVariable(page, '예측 변수', 'income')
    await runAndExpectResult(page, '선형 회귀분석')
    await expect(page.getByText('회귀계수', { exact: true })).toBeVisible()
    await expect(page.getByText('다중공선성 진단(VIF)')).toBeVisible()
  })

  test('이항 로지스틱 회귀를 실행하고 결과를 확인한다', async ({ page }) => {
    await selectAnalysis(page, /이항 로지스틱 회귀/)
    await assignVariable(page, '종속 변수', 'event_flag')
    await assignVariable(page, '예측 변수', 'age')
    await assignVariable(page, '예측 변수', 'income')
    await runAndExpectResult(page, '이항 로지스틱 회귀분석')
    await expect(page.getByText('회귀계수 (Odds Ratio 포함)')).toBeVisible()
  })

  test('주성분분석(PCA)을 실행하고 결과를 확인한다', async ({ page }) => {
    await selectAnalysis(page, /주성분분석/)
    await assignVariable(page, '분석 변수', 'score_a')
    await assignVariable(page, '분석 변수', 'score_b')
    await assignVariable(page, '분석 변수', 'age')
    await assignVariable(page, '분석 변수', 'income')
    // 추출 성분 수 기본값 2개
    await runAndExpectResult(page, /주성분분석\(PCA\)/)
    await expect(page.getByText('고유값 및 분산 기여율')).toBeVisible()
    await expect(page.getByText('주성분 적재량(Loadings)')).toBeVisible()
  })

  test('생존 분석(Kaplan-Meier)을 실행하고 결과를 확인한다', async ({ page }) => {
    await selectAnalysis(page, /생존 분석 \(Kaplan-Meier\)/)
    await assignVariable(page, '기간(시간) 변수', 'duration')
    await assignVariable(page, '이벤트 변수 (0/1)', 'event_flag')
    await assignVariable(page, '집단 변수 (선택)', 'grp2')
    await runAndExpectResult(page, '생존 분석 (Kaplan-Meier)')
    await expect(page.getByText('중앙 생존 시간')).toBeVisible()
    await expect(page.getByText('Log-rank 검정', { exact: true })).toBeVisible()
  })

  test('시계열 분해(이동평균)를 실행하고 결과를 확인한다', async ({ page }) => {
    await selectAnalysis(page, /시계열 분해 \(이동평균\)/)
    await assignVariable(page, '시계열 값 변수', 'sales')
    await assignVariable(page, '날짜 컬럼 (선택)', 'month')
    // 주기 기본값 12(월별), 관측치 48개로 최소 요건(24) 충족
    await runAndExpectResult(page, /시계열 분해/)
    await expect(page.getByText(/성분별 분해 수치/)).toBeVisible()
  })

  test('독립표본 t-검정 — 레벨 3개 집단변수에서 2개 레벨 선택 UI가 동작한다', async ({ page }) => {
    await selectAnalysis(page, /독립표본 t-검정/)
    await assignVariable(page, '종속 변수', 'score_a')
    await assignVariable(page, '집단 변수', 'grp3')

    // 레벨 3개 변수 선택 시 레벨 선택 UI가 나타나고 기본 2개가 선택된다
    const selector = levelSelector(page, 'grp3')
    await expect(selector).toBeVisible()
    await expect(selector.getByText('(2/3)')).toBeVisible()

    // 세 번째 레벨 클릭 시 최대 2개 제약으로 가장 오래된 선택이 교체된다
    await selector.getByRole('button', { name: 'G3', exact: true }).click()
    await expect(selector.getByText('(2/3)')).toBeVisible()

    await runAndExpectResult(page, '독립표본 t-검정')
    await expect(page.getByText('독립표본 t-검정 결과')).toBeVisible()
  })

  test('Mann-Whitney U — 레벨 3개 이상 집단변수는 기본 2개가 자동 선택되어 실행 버튼이 활성화된다', async ({ page }) => {
    await selectAnalysis(page, /Mann-Whitney U 검정/)
    await assignVariable(page, '종속 변수', 'score_a')
    await assignVariable(page, '집단 변수', 'grp3')

    // 회귀 방지: 레벨 3개여도 기본 2개 자동 선택 → 레벨을 건드리지 않아도 실행 가능
    const selector = levelSelector(page, 'grp3')
    await expect(selector).toBeVisible()
    await expect(selector.getByText('(2/3)')).toBeVisible()
    await expect(runButton(page)).toBeEnabled()

    await runAndExpectResult(page, 'Mann-Whitney U 검정')
    await expect(page.getByText('Mann-Whitney U 검정 결과')).toBeVisible()
  })

  test('일원배치 ANOVA — factor 레벨 2개 미만이면 검증 메시지가 표시되고 실행이 차단된다', async ({ page }) => {
    await selectAnalysis(page, /일원분산분석/)
    await assignVariable(page, '종속 변수', 'score_a')
    await assignVariable(page, '요인 변수', 'grp3')

    // 기본값: 레벨 3개 전체 선택
    const selector = levelSelector(page, 'grp3')
    await expect(selector).toBeVisible()
    await expect(selector.getByText('(3/3)')).toBeVisible()

    // 회귀 방지: 레벨을 1개까지 해제하면 검증 메시지 + 실행 버튼 비활성화
    await selector.getByRole('button', { name: 'G2', exact: true }).click()
    await selector.getByRole('button', { name: 'G3', exact: true }).click()
    await expect(selector.getByText('(1/3)')).toBeVisible()
    await expect(page.getByText(/2개 이상의 레벨이 필요합니다/)).toBeVisible()
    await expect(runButton(page)).toBeDisabled()

    // 레벨을 다시 채우면 실행 가능
    await selector.getByRole('button', { name: 'G2', exact: true }).click()
    await expect(runButton(page)).toBeEnabled()

    await runAndExpectResult(page, '일원분산분석(One-Way ANOVA)')
    await expect(page.getByText('분산분석표(ANOVA)')).toBeVisible()
  })
})
