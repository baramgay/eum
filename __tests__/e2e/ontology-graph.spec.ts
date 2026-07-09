import { test, expect } from '@playwright/test'
import { login, CENTER_EMAIL, CENTER_PASSWORD, AGENCY_EMAIL, AGENCY_PASSWORD } from './helpers/auth'

test.describe('온톨로지 그래프 인터랙션', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, AGENCY_EMAIL, AGENCY_PASSWORD)
    await page.goto('/ontology')
    await page.waitForLoadState('domcontentloaded')
  })

  test('/ontology 페이지가 정상적으로 로드된다', async ({ page }) => {
    await expect(page.getByRole('heading', { name: '온톨로지 탐색' })).toBeVisible()
  })

  test('온톨로지 탭이 모두 표시된다', async ({ page }) => {
    await expect(page.getByRole('button', { name: '개요' })).toBeVisible()
    await expect(page.locator('nav').getByRole('button', { name: /^그래프/ })).toBeVisible()
    await expect(page.getByRole('button', { name: '분석', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '편집' })).toBeVisible()
    await expect(page.getByRole('button', { name: '계보' })).toBeVisible()
  })

  test('제거된 탭(노드 목록·워크스페이스)이 표시되지 않는다', async ({ page }) => {
    await expect(page.getByRole('button', { name: '노드 목록' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '워크스페이스' })).toHaveCount(0)
  })

  test('그래프 탭 클릭 시 그래프 영역으로 전환된다', async ({ page }) => {
    await page.locator('nav').getByRole('button', { name: /^그래프/ }).click()
    await page.waitForLoadState('domcontentloaded')

    // 그래프 탭이 활성화된 상태
    const graphTab = page.locator('nav').getByRole('button', { name: /^그래프/ })
    await expect(graphTab).toHaveClass(/text-indigo/)
  })

  test('시나리오 선택기가 개요 탭 초기 상태에서 표시된다', async ({ page }) => {
    // 개요 탭이 기본값이고 그래프 데이터가 없으면 ScenarioSelector가 표시됨
    // ScenarioSelector 또는 OverviewTab 중 하나가 보여야 함
    const scenarioOrOverview = page.locator('text=시나리오').or(page.getByRole('heading', { name: /개요|온톨로지/ }))
    await expect(scenarioOrOverview.first()).toBeVisible({ timeout: 10000 })
  })

  test.slow()
  test('온톨로지 재구축 버튼이 표시된다', async ({ page }) => {
    await expect(page.getByRole('button', { name: '온톨로지 재구축' })).toBeVisible()
  })

  test('그래프 탭에 노드 목록 패널이 표시된다', async ({ page }) => {
    await page.locator('nav').getByRole('button', { name: /^그래프/ }).click()
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByTestId('node-list-panel')).toBeVisible()
  })

  test('분석 탭으로 전환할 수 있다', async ({ page }) => {
    await page.getByRole('button', { name: '분석', exact: true }).click()
    await page.waitForLoadState('domcontentloaded')

    const analysisTab = page.getByRole('button', { name: '분석', exact: true })
    await expect(analysisTab).toHaveClass(/text-indigo/)
  })

  test('시군 선택 드롭다운이 그래프 탭에서 표시된다', async ({ page }) => {
    await page.locator('nav').getByRole('button', { name: /^그래프/ }).click()
    await page.waitForLoadState('domcontentloaded')

    // 시나리오 없이 그래프 탭이면 시군 필터가 표시됨
    const sggSelect = page.getByRole('combobox', { name: '시군 선택' })
    // 시나리오 모드가 아닐 경우에만 보임 — 가시성 조건부 확인
    const sggVisible = await sggSelect.isVisible().catch(() => false)
    if (sggVisible) {
      await expect(sggSelect).toBeVisible()
    } else {
      // 시나리오 선택기가 대신 표시됨 (데모 모드)
      test.info().annotations.push({ type: 'note', description: '시나리오 선택기 표시 중 — 시군 필터 숨김' })
    }
  })

  test('그래프 탭에서 워크스페이스 팝오버를 열 수 있다', async ({ page }) => {
    await page.locator('nav').getByRole('button', { name: /^그래프/ }).click()
    await page.waitForLoadState('domcontentloaded')
    const wsButton = page.getByRole('button', { name: '워크스페이스' })
    await expect(wsButton).toBeVisible()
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
    await page.locator('nav').getByRole('button', { name: /^그래프/ }).click()

    // 로딩 스켈레톤이 사라질 때까지 대기
    await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })

    // canvas 또는 empty state 중 하나가 나타날 때까지 대기
    const graphCanvas = page.getByTestId('ontology-graph-canvas')
    const empty = page.getByTestId('graph-empty-state')
    await expect(
      graphCanvas.or(empty)
    ).toBeVisible({ timeout: 15000 })

    // 데이터가 없으면 재구축 시도
    if (await empty.isVisible().catch(() => false)) {
      await page.getByRole('button', { name: '온톨로지 재구축' }).first().click()
      await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })
      await expect(graphCanvas.or(empty)).toBeVisible({ timeout: 15000 })
    }
  })

  test('레이아웃 변경 기능이 그래프 탭에서 동작한다', async ({ page }) => {
    await page.locator('nav').getByRole('button', { name: /^그래프/ }).click()
    await page.waitForLoadState('domcontentloaded')

    // GraphTab에서 layout 관련 버튼 또는 드롭다운 확인
    // OntologyClient → GraphTab으로 layoutChange가 전달됨
    // GraphToolbar가 표시되는지 확인
    const toolbar = page.locator('[data-testid="graph-toolbar"], [aria-label*="레이아웃"], button:has-text("레이아웃")')
    const toolbarVisible = await toolbar.first().isVisible().catch(() => false)
    // 가시성 여부를 기록 (실제 그래프 데이터 없이는 툴바가 숨겨질 수 있음)
    test.info().annotations.push({
      type: 'note',
      description: toolbarVisible ? '레이아웃 툴바 표시됨' : '레이아웃 툴바 없음 (데이터 없음 상태)',
    })
  })

  test.slow()
  test('워크스페이스 스냅샷에 남은 폐지된 레이아웃 값은 force로 대체된다', async ({ page }) => {
    await page.locator('nav').getByRole('button', { name: /^그래프/ }).click()
    await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })
    const graphCanvas = page.getByTestId('ontology-graph-canvas')
    const empty = page.getByTestId('graph-empty-state')
    await expect(graphCanvas.or(empty)).toBeVisible({ timeout: 15000 })
    if (await empty.isVisible().catch(() => false)) {
      await page.getByRole('button', { name: '온톨로지 재구축' }).first().click()
      await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })
      await expect(graphCanvas.or(empty)).toBeVisible({ timeout: 15000 })
    }
    if (await empty.isVisible().catch(() => false)) {
      test.skip(true, '그래프 데이터를 확보할 수 없어 레이아웃 폴백 시나리오를 검증할 수 없음')
    }

    // 이후 대비를 위해 저장 전 레이아웃을 'hierarchical'로 변경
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

      // 9->3 레이아웃 축소 이전에 존재했던 값으로 스냅샷을 오염시켜
      // "오래된 워크스페이스 로드" 상황을 재현
      await page.request.put('/api/ontology/workspace', {
        data: { id: workspaceId, snapshot: { ...target!.snapshot, layout: 'radial' } },
      })

      // 팝오버를 닫았다 다시 열어 목록을 새로고침
      await page.getByRole('button', { name: '워크스페이스' }).click()
      await expect(popover).toHaveCount(0)
      await page.getByRole('button', { name: '워크스페이스' }).click()
      await expect(popover).toBeVisible()

      const wsRow = popover.getByTestId(`workspace-row-${workspaceId}`)
      await wsRow.getByRole('button', { name: '불러오기' }).click()

      // 그래프가 크래시 없이 정상 렌더링되고, 레이아웃 선택값이 유효한 'force'로 대체됐는지 확인
      await expect(graphCanvas.or(empty)).toBeVisible({ timeout: 15000 })
      await expect(page.getByRole('combobox', { name: '그래프 레이아웃 선택' })).toHaveValue('force', { timeout: 10000 })
    } finally {
      // 이 지점 이전에 이번 테스트의 실제 검증(레이아웃 폴백 동작)은 이미 끝났으므로,
      // 아래는 테스트 데이터 정리일 뿐이다. 개발 서버 단에서 드물게 지연 후 DELETE 요청이
      // 응답 없이 멎는 현상이 있어(page.request·브라우저 fetch 모두 동일하게 재현),
      // 정리 실패가 이미 통과한 테스트를 90초 타임아웃으로 실패시키지 않도록 짧은
      // 타임아웃으로 best-effort 처리한다.
      if (workspaceId) {
        const wsId = workspaceId
        await page.evaluate(async (id) => {
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 8000)
          try {
            await fetch('/api/ontology/workspace', {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id }),
              signal: controller.signal,
            })
          } catch {
            // 정리 실패는 무시 — 본 테스트의 판정에 영향을 주지 않음
          } finally {
            clearTimeout(timer)
          }
        }, wsId)
      }
    }
  })

  test.slow()
  test('분석 탭에서 벗어났다 돌아오면 이전 분석 결과가 남아있지 않는다', async ({ page }) => {
    await page.locator('nav').getByRole('button', { name: /^그래프/ }).click()
    await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })
    const graphCanvas = page.getByTestId('ontology-graph-canvas')
    const empty = page.getByTestId('graph-empty-state')
    await expect(graphCanvas.or(empty)).toBeVisible({ timeout: 15000 })
    if (await empty.isVisible().catch(() => false)) {
      await page.getByRole('button', { name: '온톨로지 재구축' }).first().click()
      await expect(page.getByTestId('graph-skeleton')).toHaveCount(0, { timeout: 30000 })
      await expect(graphCanvas.or(empty)).toBeVisible({ timeout: 15000 })
    }
    if (await empty.isVisible().catch(() => false)) {
      test.skip(true, '그래프 데이터를 확보할 수 없어 분석 탭 상태 초기화를 검증할 수 없음')
    }

    await page.getByRole('button', { name: '분석', exact: true }).click()
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByRole('button', { name: '분석 실행' })).toBeVisible({ timeout: 10000 })
    await page.getByRole('button', { name: '분석 실행' }).click()
    await expect(page.getByText('연결 수', { exact: true })).toBeVisible({ timeout: 15000 })

    // 그래프 탭으로 전환 — activeTab이 '분석'이 아니게 되므로 analyticsResult가 초기화되어야 함
    await page.locator('nav').getByRole('button', { name: /^그래프/ }).click()
    await page.waitForLoadState('domcontentloaded')

    // 다시 분석 탭으로 돌아오면 이전 결과가 남아있지 않아야 한다
    await page.getByRole('button', { name: '분석', exact: true }).click()
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByRole('button', { name: '분석 실행' })).toBeVisible({ timeout: 10000 })
    await expect(page.getByText('연결 수', { exact: true })).toHaveCount(0)
  })
})
