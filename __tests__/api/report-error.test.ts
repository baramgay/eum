/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/report-error/route'
import { createClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/email'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/email', () => ({ sendEmail: jest.fn().mockResolvedValue(undefined), CENTER_EMAIL: 'center@test' }))

const auth = { auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'u1' } } }) } }

function report(body: unknown, ip: string) {
  return POST(new NextRequest('http://localhost/api/report-error', {
    method: 'POST',
    headers: { 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  }))
}

describe('POST /api/report-error', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(createClient as jest.Mock).mockResolvedValue(auth)
  })

  it('본문 HTML을 이스케이프하고 digest의 특수문자를 제거한다', async () => {
    const res = await report({ message: '<a href="http://x">클릭</a>', digest: 'abc<script>', url: '/q?x=<b>' }, '1.1.1.1')
    expect(res.status).toBe(200)
    const [, subject, html] = (sendEmail as jest.Mock).mock.calls[0]
    expect(subject).toBe('[EUM] 오류 신고 — abcscript')
    expect(html).not.toContain('<a href')
    expect(html).toContain('&lt;a href=&quot;http://x&quot;&gt;')
    expect(html).toContain('/q?x=&lt;b&gt;')
  })

  it('같은 IP는 10분에 5건까지만', async () => {
    for (let i = 0; i < 5; i++) expect((await report({ message: 'm' }, '2.2.2.2')).status).toBe(200)
    expect((await report({ message: 'm' }, '2.2.2.2')).status).toBe(429)
    expect((await report({ message: 'm' }, '3.3.3.3')).status).toBe(200)
  })
})
