/**
 * @jest-environment node
 */
import { POST as connectorsTest } from '@/app/api/connectors/test/route'
import { POST as collectTest } from '@/app/api/collect/test/route'
import { createClient } from '@/lib/supabase/server'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))

function mockAuth(role?: string) {
  return { auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'u1', app_metadata: { role } } } }) } }
}

const req = (url: string, body: unknown) => new Request(url, { method: 'POST', body: JSON.stringify(body) })

describe('연결 시험 라우트 권한', () => {
  it.each([undefined, 'viewer'])('connectors/test: 역할 %s → 403', async (role) => {
    ;(createClient as jest.Mock).mockResolvedValue(mockAuth(role))
    const res = await connectorsTest(req('http://localhost/api/connectors/test', { type: 'api', url: 'http://127.0.0.1/' }))
    expect(res.status).toBe(403)
  })

  it.each([undefined, 'viewer'])('collect/test: 역할 %s → 403', async (role) => {
    ;(createClient as jest.Mock).mockResolvedValue(mockAuth(role))
    const res = await collectTest(req('http://localhost/api/collect/test', { url: 'http://127.0.0.1/' }))
    expect(res.status).toBe(403)
  })

  it('connectors/test: agency라도 내부 주소는 실패로 응답', async () => {
    ;(createClient as jest.Mock).mockResolvedValue(mockAuth('agency'))
    const res = await connectorsTest(req('http://localhost/api/connectors/test', { type: 'api', url: 'http://127.0.0.1:8080/' }))
    const body = await res.json()
    expect(body.ok).toBe(false)
    expect(body.message).toContain('내부망')
  })
})
