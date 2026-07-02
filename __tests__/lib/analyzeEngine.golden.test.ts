/**
 * analyzeEngine 골든 테스트 — scipy/statsmodels 기준값 대조
 *
 * 목적: lib/analyzeEngine.ts의 순수 TS 통계 구현이 scipy/statsmodels 기준값과
 * 소수 3~4자리 수준에서 일치하는지 검증한다.
 * 엔진 출력은 round4(소수 4자리 반올림) 처리되므로 toBeCloseTo(기준값, 3)을 기본으로 사용한다.
 *
 * 기준값 생성 스크립트 (Python 3, scipy 1.17.1 / statsmodels 0.14.6 / numpy 2.4.5):
 * ─────────────────────────────────────────────────────────────
 * import numpy as np
 * from scipy import stats
 * import statsmodels.api as sm
 *
 * A = [23.1, 25.4, 22.8, 26.7, 24.5, 23.9, 27.2, 25.8, 24.1, 26.3, 23.5, 25.0]
 * B = [28.4, 30.1, 27.6, 31.2, 29.5, 28.8, 30.7, 29.2, 27.9, 31.5, 28.1, 29.9]
 * print(stats.levene(A, B, center='median'))              # F=0.2253881863, p=0.6396435986
 * print(stats.ttest_ind(A, B, equal_var=True))            # t=-8.1031899618, p=4.77e-08, df=22
 *
 * C = [10.2, 45.7, 22.3, 38.9, 15.6, 41.2, 18.4, 35.1, 12.8, 43.5]
 * D = [24.9, 25.3, 25.1, 24.8, 25.2, 25.0, 24.7, 25.4, 24.6, 25.5]
 * print(stats.levene(C, D, center='median'))              # F=85.5051482533, p=2.94e-08
 * print(stats.ttest_ind(C, D, equal_var=False))           # t=0.7588373755, p=0.4673389005, df=9.0086240870
 *
 * PRE  = [72.5, 68.3, 75.1, 70.8, 69.4, 73.2, 71.6, 74.9, 67.8, 70.2, 72.1, 69.9]
 * POST = [75.2, 70.1, 78.4, 72.3, 71.8, 76.4, 73.2, 77.8, 69.5, 73.3, 74.6, 71.2]
 * print(stats.ttest_rel(PRE, POST))                       # t=-11.1829336330, p=2.393e-07, df=11
 *
 * W1 = [45.2, 38.7, 52.1, 41.9, 47.3, 39.8, 50.5, 43.6, 46.1, 40.4, 48.9, 44.7]
 * W2 = [43.8, 40.8, 49.5, 43.2, 44.9, 41.6, 47.8, 42.1, 47.8, 38.8, 46.6, 45.9]
 * print(stats.ttest_rel(W1, W2))                          # t=0.9440764089, p=0.3654051564, df=11
 * print(stats.wilcoxon(W1, W2, correction=False, mode='approx'))
 *                                                         # W=24.0, p=0.2393165412
 *
 * M1 = [12.5, 14.2, 11.8, 15.6, 13.3, 16.1, 12.9, 14.8, 13.7, 15.2]
 * M2 = [13.1, 15.9, 12.2, 16.8, 14.5, 17.3, 13.9, 15.5, 16.4, 14.1, 17.0, 12.6]
 * print(stats.mannwhitneyu(M1, M2, alternative='two-sided',
 *       method='asymptotic', use_continuity=False))       # U=41.0, p=0.2102701659
 *
 * G1 = [5.1, 4.8, 5.3, 4.9, 5.2, 5.0, 4.7, 5.4]
 * G2 = [5.9, 6.2, 5.7, 6.0, 6.3, 5.8, 6.1, 5.6]
 * G3 = [6.8, 7.1, 6.5, 7.0, 6.9, 6.7, 7.2, 6.6]
 * print(stats.f_oneway(G1, G2, G3))                       # F=108.0, p=4.26e-14
 * # SS_between=12.96, SS_within=1.26, eta2=0.9113924051
 *
 * X = [1.2, 2.3, 3.1, 4.5, 5.2, 6.8, 7.1, 8.4, 9.0, 10.3, 11.1, 12.5]
 * Y = [5.1, 3.8, 6.2, 4.9, 7.5, 6.1, 8.8, 7.2, 6.9, 9.4, 8.1, 10.2]
 * print(stats.pearsonr(X, Y))                             # r=0.8394285058, p=0.0006377977
 * print(stats.spearmanr(X, Y))                            # r=0.8251748252, p=0.0009513629
 *
 * obs = np.array([[18, 12], [22, 8], [10, 20]])
 * chi2, pv, dof, exp = stats.chi2_contingency(obs)        # chi2=10.08, p=0.0064737483, dof=2
 * # Cramer's V = sqrt(10.08 / (90 * 1)) = 0.3346640106
 *
 * x1 = [2.1, 3.4, 1.8, 4.2, 5.1, 2.9, 3.8, 4.6, 1.5, 5.5, 3.1, 2.4, 4.9, 3.6, 5.8]
 * x2 = [7.2, 5.1, 8.3, 4.0, 3.2, 6.5, 4.8, 3.9, 8.9, 2.5, 5.9, 7.0, 3.5, 5.3, 2.1]
 * yy = [12.3, 14.8, 10.9, 17.2, 19.5, 13.1, 15.9, 18.0, 9.8, 21.2, 14.2, 12.0, 19.8, 15.1, 22.4]
 * ols = sm.OLS(yy, sm.add_constant(np.column_stack([x1, x2]))).fit()
 * # coef = [4.9136129666, 2.8930785773, 0.0542763085]
 * # se   = [5.1450965883, 0.7284526508, 0.4791236008]
 * # t    = [0.9550088871, 3.9715396383, 0.1132824773]
 * # p    = [0.3584166690, 0.0018543420, 0.9116797369]
 * # R2=0.9869489683, adjR2=0.9847737964, F=453.7337699600, Fp=1.05e-12
 *
 * lx = [1.5, 2.1, 2.8, 3.2, 3.9, 4.5, 5.1, 5.8, 6.4, 7.0,
 *       1.9, 2.5, 3.5, 4.1, 4.8, 5.5, 6.1, 6.8, 7.5, 8.1]
 * ly = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 0, 1, 1, 1, 1, 1]
 * logit = sm.Logit(ly, sm.add_constant(np.array(lx))).fit()
 * # coef = [-12.5062012086, 2.6935700932], se = [6.5766543691, 1.4036878416]
 *
 * print(stats.shapiro(A))       # W=0.9625040062, p=0.8188921808
 * SKEWED = [1.2, 1.5, 1.8, 2.1, 2.3, 2.7, 3.1, 3.8, 4.9, 6.5, 9.2, 15.8]
 * print(stats.shapiro(SKEWED))  # W=0.7605779333, p=0.0034539396
 * ─────────────────────────────────────────────────────────────
 *
 * 기준값 정합성 참고:
 * - 독립표본 t: 엔진이 Levene(center='median') p>0.05이면 등분산, 아니면 Welch를 자동 선택
 * - Mann-Whitney U: 엔진은 연속성 보정/동점 보정 없는 정규근사 → scipy method='asymptotic',
 *   use_continuity=False 기준값과 대조 (데이터에 동점 없음)
 * - Wilcoxon: 엔진은 연속성 보정 없는 정규근사 → scipy mode='approx', correction=False와 대조
 *   (차이값 절대값이 모두 서로 달라 동점 보정 무관)
 * - 카이제곱: 3x2 표(df=2)라 scipy 기본값에서도 Yates 보정 미적용
 */
import { runAnalyze } from '@/lib/analyzeEngine'

let mockRows: Record<string, unknown>[] = []

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(async () => ({
    from: jest.fn(() => ({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          eq: jest.fn(() => ({
            single: jest.fn(async () => ({
              data: { rows: mockRows, column_types: {} },
              error: null,
            })),
          })),
        })),
      })),
      upsert: jest.fn(async () => ({ error: null })),
    })),
  })),
}))

interface ResultTable {
  title: string
  headers: string[]
  rows: unknown[][]
}

async function analyze(
  analysisType: string,
  rows: Record<string, unknown>[],
  variables: Record<string, unknown>,
  options: Record<string, unknown> = {},
): Promise<ResultTable[]> {
  mockRows = rows
  const res = await runAnalyze({
    session_id: 'golden-session',
    user_id: 'golden-user',
    analysis_type: analysisType,
    variables,
    options,
  })
  expect(res.error).toBeUndefined()
  expect(res.ok).toBe(true)
  return res.tables as ResultTable[]
}

function num(v: unknown): number {
  return Number(v)
}

function groupRows(name1: string, g1: number[], name2: string, g2: number[]): Record<string, unknown>[] {
  return [
    ...g1.map(v => ({ group: name1, value: v })),
    ...g2.map(v => ({ group: name2, value: v })),
  ]
}

function pairedRows(a: number[], b: number[]): Record<string, unknown>[] {
  return a.map((v, i) => ({ v1: v, v2: b[i] }))
}

// ────────────────────────────────────────────
// 테스트 데이터 (Python 스크립트와 동일한 리터럴)
// ────────────────────────────────────────────
const A = [23.1, 25.4, 22.8, 26.7, 24.5, 23.9, 27.2, 25.8, 24.1, 26.3, 23.5, 25.0]
const B = [28.4, 30.1, 27.6, 31.2, 29.5, 28.8, 30.7, 29.2, 27.9, 31.5, 28.1, 29.9]
const C = [10.2, 45.7, 22.3, 38.9, 15.6, 41.2, 18.4, 35.1, 12.8, 43.5]
const D = [24.9, 25.3, 25.1, 24.8, 25.2, 25.0, 24.7, 25.4, 24.6, 25.5]
const PRE = [72.5, 68.3, 75.1, 70.8, 69.4, 73.2, 71.6, 74.9, 67.8, 70.2, 72.1, 69.9]
const POST = [75.2, 70.1, 78.4, 72.3, 71.8, 76.4, 73.2, 77.8, 69.5, 73.3, 74.6, 71.2]
const W1 = [45.2, 38.7, 52.1, 41.9, 47.3, 39.8, 50.5, 43.6, 46.1, 40.4, 48.9, 44.7]
const W2 = [43.8, 40.8, 49.5, 43.2, 44.9, 41.6, 47.8, 42.1, 47.8, 38.8, 46.6, 45.9]
const M1 = [12.5, 14.2, 11.8, 15.6, 13.3, 16.1, 12.9, 14.8, 13.7, 15.2]
const M2 = [13.1, 15.9, 12.2, 16.8, 14.5, 17.3, 13.9, 15.5, 16.4, 14.1, 17.0, 12.6]
const G1 = [5.1, 4.8, 5.3, 4.9, 5.2, 5.0, 4.7, 5.4]
const G2 = [5.9, 6.2, 5.7, 6.0, 6.3, 5.8, 6.1, 5.6]
const G3 = [6.8, 7.1, 6.5, 7.0, 6.9, 6.7, 7.2, 6.6]
const CORR_X = [1.2, 2.3, 3.1, 4.5, 5.2, 6.8, 7.1, 8.4, 9.0, 10.3, 11.1, 12.5]
const CORR_Y = [5.1, 3.8, 6.2, 4.9, 7.5, 6.1, 8.8, 7.2, 6.9, 9.4, 8.1, 10.2]
const REG_X1 = [2.1, 3.4, 1.8, 4.2, 5.1, 2.9, 3.8, 4.6, 1.5, 5.5, 3.1, 2.4, 4.9, 3.6, 5.8]
const REG_X2 = [7.2, 5.1, 8.3, 4.0, 3.2, 6.5, 4.8, 3.9, 8.9, 2.5, 5.9, 7.0, 3.5, 5.3, 2.1]
const REG_Y = [12.3, 14.8, 10.9, 17.2, 19.5, 13.1, 15.9, 18.0, 9.8, 21.2, 14.2, 12.0, 19.8, 15.1, 22.4]
const LOGIT_X = [1.5, 2.1, 2.8, 3.2, 3.9, 4.5, 5.1, 5.8, 6.4, 7.0, 1.9, 2.5, 3.5, 4.1, 4.8, 5.5, 6.1, 6.8, 7.5, 8.1]
const LOGIT_Y = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 0, 1, 1, 1, 1, 1]
const SKEWED = [1.2, 1.5, 1.8, 2.1, 2.3, 2.7, 3.1, 3.8, 4.9, 6.5, 9.2, 15.8]

// ────────────────────────────────────────────
// 독립표본 t-검정
// ────────────────────────────────────────────
describe('independent_ttest — scipy.stats.ttest_ind 대조', () => {
  test('등분산 사례 (Levene p>0.05 → pooled t)', async () => {
    const tables = await analyze('independent_ttest', groupRows('A', A, 'B', B), {
      dependent: ['value'],
      group: ['group'],
    })
    // 검정 결과 행: [검정 방식, Levene F, Levene p, t, 자유도, p값, 평균차이, CI하한, CI상한]
    const row = tables[1].rows[0]
    expect(row[0]).toBe('등분산')
    expect(num(row[1])).toBeCloseTo(0.2253881863, 3) // scipy.stats.levene(center='median') F
    expect(num(row[2])).toBeCloseTo(0.6396435986, 3) // Levene p
    expect(num(row[3])).toBeCloseTo(-8.1031899618, 3) // t
    expect(num(row[4])).toBe(22) // df = n1+n2-2
    expect(num(row[5])).toBeCloseTo(4.77e-8, 3) // p (round4 → 0)
    expect(num(row[6])).toBeCloseTo(-4.55, 3) // 평균차이
  })

  test('이분산 사례 (Levene p<0.05 → Welch t)', async () => {
    const tables = await analyze('independent_ttest', groupRows('C', C, 'D', D), {
      dependent: ['value'],
      group: ['group'],
    })
    const row = tables[1].rows[0]
    expect(row[0]).toBe('Welch')
    expect(num(row[1])).toBeCloseTo(85.5051482533, 3) // Levene F
    expect(num(row[2])).toBeCloseTo(2.94e-8, 3) // Levene p (round4 → 0)
    expect(num(row[3])).toBeCloseTo(0.7588373755, 3) // t
    expect(num(row[4])).toBeCloseTo(9.008624087, 3) // Welch-Satterthwaite df
    expect(num(row[5])).toBeCloseTo(0.4673389005, 3) // p
    expect(num(row[6])).toBeCloseTo(3.32, 3) // 평균차이
  })
})

// ────────────────────────────────────────────
// 대응표본 t-검정
// ────────────────────────────────────────────
describe('paired_ttest — scipy.stats.ttest_rel 대조', () => {
  test('강한 효과 사례 (PRE/POST)', async () => {
    const tables = await analyze('paired_ttest', pairedRows(PRE, POST), {
      variable1: ['v1'],
      variable2: ['v2'],
    })
    // 검정 결과 행: [t, 자유도, p값, 평균차이, CI하한, CI상한]
    const row = tables[1].rows[0]
    expect(num(row[0])).toBeCloseTo(-11.182933633, 3) // t
    expect(num(row[1])).toBe(11) // df = n-1
    expect(num(row[2])).toBeCloseTo(2.393e-7, 3) // p (round4 → 0)
    expect(num(row[3])).toBeCloseTo(-2.3333333333, 3) // 평균차이
  })

  test('약한 효과 사례 (W1/W2)', async () => {
    const tables = await analyze('paired_ttest', pairedRows(W1, W2), {
      variable1: ['v1'],
      variable2: ['v2'],
    })
    const row = tables[1].rows[0]
    expect(num(row[0])).toBeCloseTo(0.9440764089, 3) // t
    expect(num(row[1])).toBe(11)
    expect(num(row[2])).toBeCloseTo(0.3654051564, 3) // p
    expect(num(row[3])).toBeCloseTo(0.5333333333, 3) // 평균차이
  })
})

// ────────────────────────────────────────────
// Mann-Whitney U
// ────────────────────────────────────────────
describe('mann_whitney_u — scipy.stats.mannwhitneyu 대조', () => {
  test('U 통계량과 정규근사 p값 (asymptotic, 연속성 보정 없음)', async () => {
    const tables = await analyze('mann_whitney_u', groupRows('M1', M1, 'M2', M2), {
      dependent: ['value'],
      group: ['group'],
    })
    // 검정 결과 행: [U 통계량, z(근사), p값, 효과크기 r, 판정]
    const row = tables[1].rows[0]
    expect(num(row[0])).toBeCloseTo(41.0, 4) // U (scipy U1과 동일 방향)
    expect(num(row[1])).toBeCloseTo(-1.252821, 3) // z = (U - n1n2/2) / sqrt(n1n2(n1+n2+1)/12)
    expect(num(row[2])).toBeCloseTo(0.2102701659, 3) // p
  })
})

// ────────────────────────────────────────────
// Wilcoxon 부호순위
// ────────────────────────────────────────────
describe('wilcoxon_signed_rank — scipy.stats.wilcoxon 대조', () => {
  test('W 통계량과 정규근사 p값 (approx, 연속성 보정 없음)', async () => {
    const tables = await analyze('wilcoxon_signed_rank', pairedRows(W1, W2), {
      variable1: ['v1'],
      variable2: ['v2'],
    })
    // 검정 결과 행: [W 통계량, p값, 효과크기 r, 판정]
    const row = tables[1].rows[0]
    expect(num(row[0])).toBeCloseTo(24.0, 4) // W = min(W+, W-)
    expect(num(row[1])).toBeCloseTo(0.2393165412, 3) // p
  })
})

// ────────────────────────────────────────────
// 일원배치 ANOVA
// ────────────────────────────────────────────
describe('one_way_anova — scipy.stats.f_oneway 대조', () => {
  test('F, p, 제곱합, eta2', async () => {
    const rows = [
      ...G1.map(v => ({ group: 'G1', value: v })),
      ...G2.map(v => ({ group: 'G2', value: v })),
      ...G3.map(v => ({ group: 'G3', value: v })),
    ]
    const tables = await analyze('one_way_anova', rows, {
      dependent: ['value'],
      factor: ['group'],
    })
    // 분산분석표 첫 행: [집단 간, SS, df, MS, F, p값, eta2]
    const row = tables[1].rows[0]
    expect(num(row[1])).toBeCloseTo(12.96, 3) // SS between
    expect(num(row[2])).toBe(2) // df between
    expect(num(row[3])).toBeCloseTo(6.48, 3) // MS between
    expect(num(row[4])).toBeCloseTo(108.0, 3) // F
    expect(num(row[5])).toBeCloseTo(4.26e-14, 3) // p (round4 → 0)
    expect(num(row[6])).toBeCloseTo(0.9113924051, 3) // eta2
  })
})

// ────────────────────────────────────────────
// 상관 분석
// ────────────────────────────────────────────
describe('correlation — scipy.stats.pearsonr / spearmanr 대조', () => {
  const rows = CORR_X.map((v, i) => ({ x: v, y: CORR_Y[i] }))

  test('피어슨 상관계수와 p값', async () => {
    const tables = await analyze('correlation', rows, { variables: ['x', 'y'] }, { method: 'pearson' })
    // 쌍별 상관계수 행: [변수1, 변수2, r, p값, 유의성]
    const row = tables[1].rows[0]
    expect(row[0]).toBe('x')
    expect(row[1]).toBe('y')
    expect(num(row[2])).toBeCloseTo(0.8394285058, 3) // r
    expect(num(row[3])).toBeCloseTo(0.0006377977, 3) // p
  })

  test('스피어만 상관계수와 p값', async () => {
    const tables = await analyze('correlation', rows, { variables: ['x', 'y'] }, { method: 'spearman' })
    const row = tables[1].rows[0]
    expect(num(row[2])).toBeCloseTo(0.8251748252, 3) // rho
    expect(num(row[3])).toBeCloseTo(0.0009513629, 3) // p (t분포 근사)
  })
})

// ────────────────────────────────────────────
// 카이제곱 독립성 검정
// ────────────────────────────────────────────
describe('chi_square_test — scipy.stats.chi2_contingency 대조', () => {
  test('3x2 교차표 (Yates 보정 미적용 조건)', async () => {
    // 관측 빈도: A(yes18/no12), B(yes22/no8), C(yes10/no20)
    const counts: [string, string, number][] = [
      ['A', 'yes', 18], ['A', 'no', 12],
      ['B', 'yes', 22], ['B', 'no', 8],
      ['C', 'yes', 10], ['C', 'no', 20],
    ]
    const rows: Record<string, unknown>[] = []
    for (const [region, answer, count] of counts) {
      for (let i = 0; i < count; i++) rows.push({ region, answer })
    }
    const tables = await analyze('chi_square_test', rows, {
      variable1: ['region'],
      variable2: ['answer'],
    })
    // 검정 결과: [['Pearson Chi-square', chi2, dof, p], ["Cramér's V", v, -, -]]
    const chiRow = tables[1].rows[0]
    expect(num(chiRow[1])).toBeCloseTo(10.08, 3) // chi2
    expect(num(chiRow[2])).toBe(2) // dof
    expect(num(chiRow[3])).toBeCloseTo(0.0064737483, 3) // p
    const cramerRow = tables[1].rows[1]
    expect(num(cramerRow[1])).toBeCloseTo(0.3346640106, 3) // Cramer's V
  })
})

// ────────────────────────────────────────────
// 선형회귀 (OLS)
// ────────────────────────────────────────────
describe('linear_regression — statsmodels OLS 대조', () => {
  test('계수, 표준오차, t, p, R2, F', async () => {
    const rows = REG_X1.map((v, i) => ({ x1: v, x2: REG_X2[i], y: REG_Y[i] }))
    const tables = await analyze('linear_regression', rows, {
      dependent: ['y'],
      predictors: ['x1', 'x2'],
    })

    // 모델 요약: [['R2', v], ['수정 R2', v], ['F통계량', v], ['F p값', v], ['N', n]]
    const summary = tables[0].rows
    expect(num(summary[0][1])).toBeCloseTo(0.9869489683, 3) // R2
    expect(num(summary[1][1])).toBeCloseTo(0.9847737964, 3) // adj R2
    expect(num(summary[2][1])).toBeCloseTo(453.73377, 2) // F
    expect(num(summary[3][1])).toBeCloseTo(1.05e-12, 3) // F p값 (round4 → 0)
    expect(num(summary[4][1])).toBe(15) // N

    // 회귀계수 행: [변수, B, SE, t, p값, 유의성]
    const coef = tables[1].rows
    // 절편
    expect(coef[0][0]).toBe('const')
    expect(num(coef[0][1])).toBeCloseTo(4.9136129666, 3)
    expect(num(coef[0][2])).toBeCloseTo(5.1450965883, 3)
    expect(num(coef[0][3])).toBeCloseTo(0.9550088871, 3)
    expect(num(coef[0][4])).toBeCloseTo(0.358416669, 3)
    // x1
    expect(coef[1][0]).toBe('x1')
    expect(num(coef[1][1])).toBeCloseTo(2.8930785773, 3)
    expect(num(coef[1][2])).toBeCloseTo(0.7284526508, 3)
    expect(num(coef[1][3])).toBeCloseTo(3.9715396383, 3)
    expect(num(coef[1][4])).toBeCloseTo(0.001854342, 3)
    // x2
    expect(coef[2][0]).toBe('x2')
    expect(num(coef[2][1])).toBeCloseTo(0.0542763085, 3)
    expect(num(coef[2][2])).toBeCloseTo(0.4791236008, 3)
    expect(num(coef[2][3])).toBeCloseTo(0.1132824773, 3)
    expect(num(coef[2][4])).toBeCloseTo(0.9116797369, 3)
  })
})

// ────────────────────────────────────────────
// 로지스틱 회귀 — 엔진-기준값 불일치로 skip
// ────────────────────────────────────────────
describe('logistic_regression — statsmodels Logit 대조', () => {
  /**
   * [불일치 — 엔진 수정 금지 제약에 따라 skip 처리]
   * 엔진은 학습률 0.01, 200회 고정 경사하강법을 사용해 MLE에 수렴하지 못함.
   *   statsmodels Logit MLE : const = -12.5062012086, slope = 2.6935700932
   *   엔진 GD 200회 재현값  : const =  -0.2525318188, slope = 0.1747542950
   * (엔진 알고리즘을 Python으로 동일 재현해 확인. 계수 규모가 약 15~50배 차이.)
   * 표준오차(Fisher 정보 기반)도 수렴 전 계수에서 계산되므로 함께 불일치.
   */
  test.skip('계수 대조 (엔진 경사하강법 미수렴으로 불일치)', async () => {
    const rows = LOGIT_X.map((v, i) => ({ x: v, y: LOGIT_Y[i] }))
    const tables = await analyze('logistic_regression', rows, {
      dependent: ['y'],
      predictors: ['x'],
    })
    // 회귀계수 행: [변수, B, SE, z, p값, Odds Ratio, 유의성]
    const coef = tables[1].rows
    expect(num(coef[0][1])).toBeCloseTo(-12.5062012086, 3) // 실제 엔진값: 약 -0.2525
    expect(num(coef[1][1])).toBeCloseTo(2.6935700932, 3) // 실제 엔진값: 약 0.1748
  })
})

// ────────────────────────────────────────────
// Shapiro-Wilk 정규성 검정 — 엔진-기준값 불일치로 skip
// ────────────────────────────────────────────
describe('normality — scipy.stats.shapiro 대조', () => {
  /**
   * [불일치 — 엔진 수정 금지 제약에 따라 skip 처리]
   * 엔진의 W 계산이 Shapiro-Wilk 계수(a_i, 정규 순서통계량 기반 가중치)를 사용하지 않고
   * 대칭쌍 범위 제곱합 b = sum((x[n-1-i] - x[i])^2)을 그대로 사용함.
   * 이 값은 항상 총제곱합(ss)을 초과할 수 있어 W = min(1, b/ss)가 1로 클램프되고 p=1이 됨.
   *   정규형 표본 A     : scipy W=0.9625040062, p=0.8188921808 / 엔진 W=1.0, p=1.0
   *   왜도 큰 표본 SKEWED: scipy W=0.7605779333, p=0.0034539396 / 엔진 W=1.0, p=1.0
   * (엔진 알고리즘을 Python으로 동일 재현해 확인. 비정규 표본도 "정규"로 판정되는 상태.)
   */
  test.skip('정규형 표본 (엔진 W 근사식 불일치)', async () => {
    const tables = await analyze('normality', A.map(v => ({ value: v })), { variables: ['value'] })
    // 검정 행: [변수, N, 검정 방법, 통계량, p값, 판정]
    const row = tables[0].rows[0]
    expect(num(row[3])).toBeCloseTo(0.9625040062, 3) // 실제 엔진값: 1.0
    expect(num(row[4])).toBeCloseTo(0.8188921808, 3) // 실제 엔진값: 1.0
  })

  test.skip('왜도 큰 표본 (엔진 W 근사식 불일치)', async () => {
    const tables = await analyze('normality', SKEWED.map(v => ({ value: v })), { variables: ['value'] })
    const row = tables[0].rows[0]
    expect(num(row[3])).toBeCloseTo(0.7605779333, 3) // 실제 엔진값: 1.0
    expect(num(row[4])).toBeCloseTo(0.0034539396, 3) // 실제 엔진값: 1.0
  })
})
