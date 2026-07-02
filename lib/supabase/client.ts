import { createBrowserClient } from '@supabase/ssr'
import * as Sentry from '@sentry/nextjs'

/** 세션 갱신 최종 실패 시 발행되는 전역 커스텀 이벤트 */
export const SESSION_EXPIRED_EVENT = 'eum:session-expired'
/** 세션이 정상 복구(토큰 갱신 성공)됐을 때 발행되는 전역 커스텀 이벤트 */
export const SESSION_RECOVERED_EVENT = 'eum:session-recovered'

/** 네트워크 오류 시 재시도 횟수(최초 1회 + 재시도 3회) */
const MAX_REFRESH_RETRIES = 3
/** 지수 백오프 기본 대기(ms): 1s → 2s → 4s */
const BASE_BACKOFF_MS = 1000

let listenerRegistered = false
let refreshFailed = false

function isBrowser() {
  return typeof window !== 'undefined'
}

/** Supabase 토큰 갱신 요청인지 판별 */
function isTokenRefreshRequest(input: RequestInfo | URL): boolean {
  const url =
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  return url.includes('/auth/v1/token') && url.includes('grant_type=refresh_token')
}

function notifySessionExpired(error: unknown) {
  refreshFailed = true
  if (isBrowser()) {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT))
  }
  Sentry.captureException(
    error instanceof Error ? error : new Error('Supabase session refresh failed'),
    { tags: { feature: 'supabase-session-refresh' } }
  )
}

function notifySessionRecovered() {
  if (!refreshFailed) return
  refreshFailed = false
  if (isBrowser()) {
    window.dispatchEvent(new CustomEvent(SESSION_RECOVERED_EVENT))
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 토큰 갱신 요청에 한해 네트워크 오류(예: ERR_NAME_NOT_RESOLVED → fetch TypeError)를
 * 지수 백오프로 재시도하고, 최종 실패 시 전역 이벤트로 알리는 fetch 래퍼.
 * 그 외 요청은 기본 fetch에 그대로 위임한다.
 */
async function fetchWithRefreshRetry(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  if (!isBrowser() || !isTokenRefreshRequest(input)) {
    return fetch(input, init)
  }

  let lastError: unknown
  for (let attempt = 0; attempt <= MAX_REFRESH_RETRIES; attempt++) {
    try {
      const response = await fetch(input, init)
      if (response.ok) notifySessionRecovered()
      return response
    } catch (error) {
      // fetch가 던지는 오류는 네트워크 단계 실패(DNS 해석 실패 등)뿐이다.
      lastError = error
      if (attempt < MAX_REFRESH_RETRIES) {
        await wait(BASE_BACKOFF_MS * 2 ** attempt)
      }
    }
  }

  notifySessionExpired(lastError)
  throw lastError
}

export function createClient() {
  const client = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { fetch: fetchWithRefreshRetry } }
  )

  // createBrowserClient는 기본적으로 싱글턴을 반환하므로 리스너는 1회만 등록한다.
  if (isBrowser() && !listenerRegistered) {
    listenerRegistered = true
    client.auth.onAuthStateChange((event) => {
      if (event === 'TOKEN_REFRESHED') {
        // 갱신 성공 → 이전 실패 상태였다면 복구 알림
        notifySessionRecovered()
      } else if (event === 'SIGNED_OUT' && refreshFailed) {
        // 갱신 실패 끝에 세션이 소멸된 경우에만 만료 알림(정상 로그아웃은 제외)
        window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT))
      }
    })
  }

  return client
}
