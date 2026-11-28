/**
 * @jest-environment node
 */
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'
process.env.NEXT_PUBLIC_AUTH_DISABLED = 'true'

import { proxy } from '@/proxy'

jest.mock('@supabase/ssr', () => ({
  createServerClient: jest.fn(() => ({
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null } }) },
  })),
}))

jest.mock('@/lib/telemetry', () => ({ recordAccessLog: jest.fn() }))

jest.mock('next/server', () => ({
  NextResponse: {
    next: jest.fn(() => ({ type: 'next', status: 200, cookies: { set: jest.fn() } })),
    redirect: jest.fn((url: URL) => ({ type: 'redirect', url: url.toString(), status: 307 })),
    json: jest.fn((body: unknown, init?: { status?: number }) => ({ type: 'json', body, status: init?.status })),
  },
}))

function req(path: string, method = 'GET') {
  const base = new URL('http://localhost' + path)
  return {
    method,
    nextUrl: Object.assign(base, { clone: () => new URL(base.toString()) }),
    cookies: { getAll: () => [], set: jest.fn() },
    headers: new Headers(),
  } as never
}

type Res = { type: string; status?: number; url?: string; body?: { error?: string } }

describe('proxy — 공개 체험 모드 게스트', () => {
  it.each(['/', '/portal', '/quality', '/collect'])('페이지 %s 통과', async (p) => {
    expect(((await proxy(req(p))) as unknown as Res).type).toBe('next')
  })

  it.each(['/api/catalog', '/api/quality', '/api/overview'])('조회 API %s 통과(라우트가 공개 범위 결정)', async (p) => {
    expect(((await proxy(req(p))) as unknown as Res).type).toBe('next')
  })

  it.each([
    ['/api/catalog', 'POST'], ['/api/catalog/x', 'PATCH'], ['/api/collect/x', 'DELETE'],
    ['/api/connectors/test', 'POST'], ['/api/admin/users', 'POST'],
  ])('쓰기 API %s %s → 401', async (p, m) => {
    const res = (await proxy(req(p, m))) as unknown as Res
    expect(res.status).toBe(401)
    expect(res.body?.error).toContain('조회만')
  })

  it.each(['/api/ai/chat', '/api/guide-chatbot'])('게스트 AI %s POST 통과(라우트가 IP 제한·일일 총량 적용)', async (p) => {
    expect(((await proxy(req(p, 'POST'))) as unknown as Res).type).toBe('next')
  })

  it('공개 접두 경로(텍스트 분석)는 쓰기여도 통과', async () => {
    expect(((await proxy(req('/api/ontology/text-analysis', 'POST'))) as unknown as Res).type).toBe('next')
  })

  it('/login은 홈으로', async () => {
    const res = (await proxy(req('/login'))) as unknown as Res
    expect(res.type).toBe('redirect')
    expect(res.url).toBe('http://localhost/')
  })
})
