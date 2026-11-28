import { checkAndIncrementQuota, GUEST_USER_ID } from '@/lib/ai/quotas'

describe('checkAndIncrementQuota — 게스트', () => {
  const rpc = jest.fn()
  beforeEach(() => rpc.mockReset())

  it('게스트는 전체 일일 총량 RPC로 판정', async () => {
    rpc.mockResolvedValue({ data: { allowed: false, reason: '소진' }, error: null })
    const r = await checkAndIncrementQuota(GUEST_USER_ID, { rpc } as never)
    expect(rpc).toHaveBeenCalledWith('increment_guest_ai_quota', { p_daily_limit: 300 })
    expect(r).toEqual({ allowed: false, reason: '소진' })
  })

  it('로그인 사용자는 개인 쿼터 RPC', async () => {
    rpc.mockResolvedValue({ data: { allowed: true }, error: null })
    await checkAndIncrementQuota('8f0c0000-0000-0000-0000-000000000000', { rpc } as never)
    expect(rpc).toHaveBeenCalledWith('increment_and_check_quota', { p_user_id: '8f0c0000-0000-0000-0000-000000000000' })
  })

  it('RPC 오류면 차단(fail-closed)', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'down' } })
    expect((await checkAndIncrementQuota(GUEST_USER_ID, { rpc } as never)).allowed).toBe(false)
  })
})
