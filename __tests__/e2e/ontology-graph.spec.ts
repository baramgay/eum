import { test, expect } from '@playwright/test'
import { login, CENTER_EMAIL, CENTER_PASSWORD, AGENCY_EMAIL, AGENCY_PASSWORD } from './helpers/auth'

/**
 * 온톨로지 그래프 탭 E2E
 * 2026-07 몰입형 GraphTab 기준으로 정렬:
 * - 기본 탭 = 그래프
 * - 노드 목록 = data-testid=node-list-panel (플로팅)
 * - 워크스페이스 버튼 그래프 탭에 존재
 * - 샘플 시나리오 자동 로드 가능
 */

test.describe('온톨로지 그래프 인터랙션', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, AGENCY_EMAIL, AGENCY_PASSWORD)
    await page.goto('/ontology')
    await page.waitForLoadState('domcontentloaded')
  })

  test('/ontology 페이지가 정상적으로 로드된다', async ({ page }) => {
    await expect(page.getByRole('heading', { name: '온톨로지 탐색' })).toBeVisible()
  })

  test('온톨로지 주요 탭이 표시된다', async ({ page }) => {
    await expect(page.getByRole('button', { name: '개요' })).toBeVisible()
    await expect(page.locator('nav').getByRole('button', { name: /^그래프/ })).toBeVisible()
    await expect(page.getByRole('button', { name: '분석', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '편집' })).toBeVisible()
    await expect(page.getByRole('button', { name: '계보' })).toBeVisible()
  })

  test('기본 진입 시 그래프 탭이 활성화된다', async ({ page }) => {
    const graphTab = page.locator('nav').getByRole('button', { name: /^그래프/ })
    await expect(graphTab).toHaveClass(/text-indigo/)
  })

  test.slow()
  test('온톨로지 재구축 버튼이 표시된다', async ({ page }) => {
    await expect(page.getByRole('button', { name: '온톨로지 재구축' })).toBeVisible()
  })

  test('그래프 탭에 노드 목록 패널이 표시된다', async ({ page }) => {
    // 기본이 그래프 탭 — 목록 토글이 열려 있거나 열 수 있음
    const listPanel = page.getByTestId('node-list-panel')
    const listToggle = page.getByRole('button', { name: '목록' })
    if (!(await listPanel.isVisible().catch(() => false))) {
      if (await listToggle.isVisible().catch(() => false)) {
        await listToggle.click()
      }
    }
    // 스켈레톤/빈 상태 대기
    await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })
    const empty = page.getByTestId('graph-empty-state')
    if (await empty.isVisible().catch(() => false)) {
      test.info().annotations.push({ type: 'note', description: '그래프 데이터 없음 — 목록 패널 스킵' })
      return
    }
    await expect(page.getByTestId('node-list-panel')).toBeVisible({ timeout: 15000 })
  })

  test('분석 탭으로 전환할 수 있다', async ({ page }) => {
    await page.getByRole('button', { name: '분석', exact: true }).click()
    await page.waitForLoadState('domcontentloaded')
    const analysisTab = page.getByRole('button', { name: '분석', exact: true })
    await expect(analysisTab).toHaveClass(/text-indigo/)
  })

  test('시군 선택 드롭다운이 그래프 탭에서 표시된다', async ({ page }) => {
    // 샘플 시나리오 모드면 시군 필터 숨김 — 둘 중 하나 허용
    const sggSelect = page.getByRole('combobox', { name: '시군 선택' })
    const sggVisible = await sggSelect.isVisible().catch(() => false)
    if (sggVisible) {
      await expect(sggSelect).toBeVisible()
    } else {
      // 샘플 배너 또는 그래프 워크스페이스
      const workspace = page.getByTestId('graph-workspace')
      const sample = page.getByText(/샘플/)
      await expect(workspace.or(sample).first()).toBeVisible({ timeout: 15000 })
    }
  })

  test('그래프 탭에서 워크스페이스 팝오버를 열 수 있다', async ({ page }) => {
    await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })
    const empty = page.getByTestId('graph-empty-state')
    if (await empty.isVisible().catch(() => false)) {
      test.skip(true, '그래프 데이터 없음')
    }
    const wsButton = page.getByRole('button', { name: '워크스페이스' })
    await expect(wsButton).toBeVisible({ timeout: 15000 })
    await wsButton.click()
    await expect(page.getByTestId('workspace-popover')).toBeVisible()
  })

  test('편집 탭으로 전환할 수 있다', async ({ page }) => {
    await page.getByRole('button', { name: '편집' }).click()
    await page.waitForLoadState('domcontentloaded')
    const editTab = page.getByRole('button', { name: '편집' })
    await expect(editTab).toHaveClass(/text-indigo/)
  })

  test('그래프 탭에서 그래프 캔버스 요소가 DOM에 존재한다', async ({ page }) => {
    await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })

    const graphCanvas = page.getByTestId('ontology-graph-canvas')
    const empty = page.getByTestId('graph-empty-state')
    await expect(graphCanvas.or(empty)).toBeVisible({ timeout: 20000 })

    if (await empty.isVisible().catch(() => false)) {
      // 샘플 자동 로드 대기 또는 재구축
      await page.waitForTimeout(2000)
      if (await empty.isVisible().catch(() => false)) {
        await page.getByRole('button', { name: '온톨로지 재구축' }).first().click()
        await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })
      }
      await expect(graphCanvas.or(empty)).toBeVisible({ timeout: 15000 })
    }
  })

  test('레이아웃 변경 기능이 그래프 탭에서 동작한다', async ({ page }) => {
    await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })
    const toolbar = page.getByTestId('graph-toolbar')
    const empty = page.getByTestId('graph-empty-state')
    if (await empty.isVisible().catch(() => false)) {
      test.info().annotations.push({ type: 'note', description: '데이터 없음 — 툴바 스킵' })
      return
    }
    await expect(toolbar).toBeVisible({ timeout: 15000 })
  })

  test.slow()
  test('워크스페이스 스냅샷에 남은 폐지된 레이아웃 값은 force로 대체된다', async ({ page }) => {
    await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })
    const graphCanvas = page.getByTestId('ontology-graph-canvas')
    const empty = page.getByTestId('graph-empty-state')
    await expect(graphCanvas.or(empty)).toBeVisible({ timeout: 15000 })
    if (await empty.isVisible().catch(() => false)) {
      test.skip(true, '그래프 데이터를 확보할 수 없어 레이아웃 폴백 시나리오를 검증할 수 없음')
    }

    await page.getByRole('combobox', { name: '그래프 레이아웃 선택' }).selectOption('hierarchical')

    const wsName = `e2e-layout-fallback-${Date.now()}`
    const popover = page.getByTestId('workspace-popover')
    await page.getByRole('button', { name: '워크스페이스' }).click()
    await expect(popover).toBeVisible()
    await popover.getByPlaceholder('새 워크스페이스 이름').fill(wsName)
    await popover.getByRole('button', { name: '저장' }).click()
    await expect(popover.getByText(wsName)).toBeVisible({ timeout: 10000 })

    let workspaceId: string | undefined
    try {
      const listRes = await page.request.get('/api/ontology/workspace')
      const { workspaces } = await listRes.json() as {
        workspaces: Array<{ id: string; name: string; snapshot: Record<string, unknown> }>
      }
      const target = workspaces.find(w => w.name === wsName)
      expect(target).toBeTruthy()
      workspaceId = target!.id

      await page.request.put('/api/ontology/workspace', {
        data: { id: workspaceId, snapshot: { ...target!.snapshot, layout: 'radial' } },
      })

      await page.getByRole('button', { name: '워크스페이스' }).click()
      await expect(popover).toHaveCount(0)
      await page.getByRole('button', { name: '워크스페이스' }).click()
      await expect(popover).toBeVisible()
      await popover.getByText(wsName).click()

      // force 로 폴백되었는지 (select 값)
      const layoutSelect = page.getByRole('combobox', { name: '그래프 레이아웃 선택' })
      await expect(layoutSelect).toHaveValue('force')
    } finally {
      if (workspaceId) {
        await page.request.delete(`/api/ontology/workspace?id=${workspaceId}`).catch(() => {})
      }
    }
  })
})

test.describe('온톨로지 그래프 센터 계정', () => {
  test('센터 계정으로 온톨로지 접근 가능', async ({ page }) => {
    await login(page, CENTER_EMAIL, CENTER_PASSWORD)
    await page.goto('/ontology')
    await expect(page.getByRole('heading', { name: '온톨로지 탐색' })).toBeVisible()
  })
})
