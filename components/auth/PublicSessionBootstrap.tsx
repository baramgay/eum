'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { createClient } from '@/lib/supabase/client'

/**
 * 공개 체험 모드(`NEXT_PUBLIC_AUTH_DISABLED=true`)에서만 동작한다.
 * 세션이 없으면 Supabase 익명 로그인을 1회 시도하고, 성공 시 서버 컴포넌트를
 * 새로고침해 익명 사용자 기준으로 다시 렌더링한다.
 *
 * 전제: Supabase Dashboard → Authentication → Providers → Anonymous 허용.
 * 비활성화 상태면 콘솔 경고만 남기고 게스트(읽기 제한) 상태로 둔다.
 */
export default function PublicSessionBootstrap() {
  const router = useRouter()
  const tried = useRef(false)

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_AUTH_DISABLED !== 'true') return
    if (tried.current) return
    tried.current = true

    const supabase = createClient()
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) return
      supabase.auth.signInAnonymously().then(({ error }) => {
        if (!error) {
          router.refresh()
        } else {
          console.warn('[public-mode] anonymous sign-in failed:', error.message)
          toast.error('체험 세션을 시작하지 못했습니다. 잠시 후 새로고침해주세요.')
        }
      })
    })
  }, [router])

  return null
}
