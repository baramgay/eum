'use client'

import { useEffect, useState } from 'react'

interface QuotaInfo {
  daily_remaining: number
  daily_limit: number
}

type QuotaBadgeVariant = 'header' | 'surface'

interface QuotaBadgeProps {
  /** 값이 바뀔 때마다 할당량을 다시 조회한다 (질의 완료 후 증가시켜 갱신) */
  refreshKey?: number
  /** header: 진한 색 헤더 위, surface: 밝은 카드 표면 위 */
  variant?: QuotaBadgeVariant
  className?: string
}

/**
 * 사용자별 LLM 일일 할당량 배지.
 * /api/user/quota 를 조회해 남은 횟수/한도를 표시한다.
 * 비로그인(401)·네트워크 오류 시에는 아무것도 렌더링하지 않는다.
 */
export default function QuotaBadge({
  refreshKey = 0,
  variant = 'surface',
  className = '',
}: QuotaBadgeProps) {
  const [quota, setQuota] = useState<QuotaInfo | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/user/quota')
      .then(r => (r.ok ? r.json() : null))
      .then((d: Partial<QuotaInfo> | null) => {
        if (cancelled) return
        if (d && typeof d.daily_remaining === 'number' && typeof d.daily_limit === 'number') {
          setQuota({ daily_remaining: d.daily_remaining, daily_limit: d.daily_limit })
        }
      })
      .catch(() => {
        // 비로그인·네트워크 오류 시 배지 미표시
      })
    return () => {
      cancelled = true
    }
  }, [refreshKey])

  if (quota === null) return null

  const tone =
    quota.daily_remaining <= 10 ? 'danger' : quota.daily_remaining <= 30 ? 'warn' : 'ok'

  const toneClass =
    variant === 'header'
      ? {
          danger: 'bg-red-500/80 text-white',
          warn: 'bg-yellow-400/90 text-gray-900',
          ok: 'bg-indigo-500 text-indigo-100',
        }[tone]
      : {
          danger: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
          warn: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
          ok: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
        }[tone]

  return (
    <span
      className={`inline-flex items-center text-xs px-1.5 py-0.5 rounded-full font-normal whitespace-nowrap ${toneClass} ${className}`}
      title={`오늘 남은 AI 질의 ${quota.daily_remaining}회 / 일일 한도 ${quota.daily_limit}회`}
      aria-label={`오늘 남은 AI 질의 ${quota.daily_remaining}회, 일일 한도 ${quota.daily_limit}회`}
    >
      {quota.daily_remaining}/{quota.daily_limit}
    </span>
  )
}
