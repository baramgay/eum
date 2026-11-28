export interface RateLimitResult {
  allowed: boolean
  remaining: number
  resetAt: number
}

/**
 * 메모리 기반 슬라이딩 윈도우 속도 제한기.
 * - 단일 프로세스/인스턴스 내에서만 정확하게 동작한다.
 * - 분산 환경에서는 Redis 등 외부 저장소 기반 제한기로 교체해야 한다.
 */
export class SlidingWindowRateLimiter {
  private windows = new Map<string, number[]>()

  constructor(
    private windowMs: number,
    private limit: number
  ) {}

  /**
   * 주어진 키의 현재 요청이 허용되는지 확인하고, 허용되면 타임스탬프를 기록한다.
   */
  isAllowed(key: string): RateLimitResult {
    const now = Date.now()
    const windowStart = now - this.windowMs

    const history = this.windows.get(key) ?? []
    const active = history.filter(ts => ts > windowStart)

    const allowed = active.length < this.limit
    if (allowed) {
      active.push(now)
    }

    this.windows.set(key, active)

    const oldest = active[0] ?? now
    const resetAt = oldest + this.windowMs
    const remaining = Math.max(0, this.limit - active.length)

    return { allowed, remaining, resetAt }
  }

  /**
   * 특정 키의 기록을 제거한다. 주로 테스트에서 사용한다.
   */
  reset(key: string): void {
    this.windows.delete(key)
  }

  /**
   * 모든 기록을 제거한다. 주로 테스트에서 사용한다.
   */
  resetAll(): void {
    this.windows.clear()
  }
}

/** 요청자 IP. Vercel이 넣는 x-forwarded-for의 첫 값을 쓴다. */
export function getClientIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown'
}

/**
 * LLM을 부르는 모든 엔드포인트가 공유하는 IP 단위 제한 (분당 20회).
 * 사용자별 제한만으로는 계정을 새로 만들어 우회할 수 있어 비용 상한 역할을 겸한다.
 * shortcut: 인스턴스 메모리 기준이라 서버리스 인스턴스가 늘면 느슨해진다. 전역 일일 상한은 DB 카운터로 옮길 것.
 */
export const aiIpLimiter = new SlidingWindowRateLimiter(60_000, 20)
