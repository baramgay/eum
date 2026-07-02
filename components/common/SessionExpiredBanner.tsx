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
      className="fixed inset-x-0 top-0 z-[1300] border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <p className="truncate text-sm text-gray-700 dark:text-gray-300">
            세션이 만료되었습니다. 다시 로그인해 주세요.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/login"
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            로그인
          </Link>
          <button
            type="button"
            onClick={() => setVisible(false)}
            aria-label="배너 닫기"
            className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
