import { execFileSync } from 'child_process'
import type { Page } from '@playwright/test'

export const CENTER_EMAIL = process.env.TEST_CENTER_EMAIL || 'center@test.eum'
// 비밀번호는 저장소에 두지 않는다 — CI는 GitHub 시크릿, 로컬은 환경변수(test_accounts.txt 참고)
export const CENTER_PASSWORD = process.env.TEST_CENTER_PASSWORD ?? ''
export const AGENCY_EMAIL = process.env.TEST_AGENCY_EMAIL || 'agency.changwon@test.eum'
export const AGENCY_PASSWORD = process.env.TEST_AGENCY_PASSWORD ?? ''

export async function login(page: Page, email: string, password: string) {
  // 열린 메뉴/다이얼로그가 남아 있으면 납비게이션을 막을 수 있으므로 닫기
  await page.keyboard.press('Escape')
  await page.goto('/login', { waitUntil: 'load' })
  await page.getByRole('textbox', { name: '이메일' }).fill(email)
  await page.getByRole('textbox', { name: '비밀번호' }).fill(password)
  await page.getByRole('button', { name: '로그인' }).click()
  await page.waitForURL('/', { waitUntil: 'load' })
}

export function seedFixtures() {
  execFileSync('node', ['scripts/e2e-seed.mjs'], { stdio: 'inherit', env: process.env })
}

export function cleanupFixtures() {
  execFileSync('node', ['scripts/e2e-seed.mjs', '--cleanup'], { stdio: 'inherit', env: process.env })
}
