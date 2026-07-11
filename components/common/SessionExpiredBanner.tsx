'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, X } from 'lucide-react'
import { SESSION_EXPIRED_EVENT, SESSION_RECOVERED_EVENT } from '@/lib/supabase/client'

/**
 * Supabase 세션 갱신 최종 실패 시 상단에 고정 표시되는 전역 배너.
 * lib/supabase/client.ts가 발행하는 커스텀 이벤트를 수신한다.
 */
export default function SessionExpiredBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const show = () => setVisible(true)
    const hide = () => setVisible(false)
    window.addEventListener(SESSION_EXPIRED_EVENT, show)
    window.addEventListener(SESSION_RECOVERED_EVENT, hide)
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, show)
      window.removeEventListener(SESSION_RECOVERED_EVENT, hide)
    }
  }, [])

  if (!visible) return null

  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-[1300] border-b border-amber-300 bg-amber-50 shadow-md dark:border-amber-700 dark:bg-amber-950/95"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-amber-900 dark:text-amber-100">
              세션이 만료되었거나 갱신에 실패했습니다
            </p>
            <p className="truncate text-xs text-amber-800/80 dark:text-amber-200/80">
              저장하지 않은 작업이 있을 수 있습니다. 다시 로그인해 주세요.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/login"
            className="rounded-lg bg-amber-700 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500"
          >
            로그인
          </Link>
          <button
            type="button"
            onClick={() => setVisible(false)}
            aria-label="배너 닫기"
            className="rounded-lg p-1.5 text-amber-800 transition-colors hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
