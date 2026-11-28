export const runtime = 'nodejs'

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { sendEmail, CENTER_EMAIL } from '@/lib/email'
import { SlidingWindowRateLimiter, getClientIp } from '@/lib/rate-limit'

/** IP당 10분에 5건 — 오류 화면 반복 신고·메일 폭탄 방지 */
const reportLimiter = new SlidingWindowRateLimiter(10 * 60_000, 5)

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** 신고 본문은 사용자 입력이므로 길이를 자르고 HTML 이스케이프한다 */
const field = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim() ? escapeHtml(v.slice(0, max)) : '없음'

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: '인증이 필요합니다' }, { status: 401 })
    }

    if (!reportLimiter.isAllowed(getClientIp(req)).allowed) {
      return NextResponse.json({ error: '신고가 너무 많습니다. 잠시 후 다시 시도해 주세요.' }, { status: 429 })
    }

    const body = (await req.json()) as {
      message?: unknown
      digest?: unknown
      url?: unknown
    }
    const digest = typeof body.digest === 'string' ? body.digest.replace(/[^\w-]/g, '').slice(0, 64) : ''

    await sendEmail(
      CENTER_EMAIL,
      `[EUM] 오류 신고${digest ? ` — ${digest}` : ''}`,
      `<p>EUM 플랫폼에서 오류가 신고되었습니다.</p>
       <p><strong>메시지:</strong> ${field(body.message, 2000)}</p>
       <p><strong>Digest:</strong> ${digest || '없음'}</p>
       <p><strong>URL:</strong> ${field(body.url, 500)}</p>
       <p><strong>신고 시각:</strong> ${new Date().toISOString()}</p>`
    )

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json(
      { error: '오류 신고 처리 중 문제가 발생했습니다' },
      { status: 500 }
    )
  }
}
