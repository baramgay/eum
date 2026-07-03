import { isPrivilegedRole, safeCompare, requireUser } from '@/lib/api/auth'

describe('safeCompare', () => {
  it('동일한 문자열은 true를 반환한다', () => {
    expect(safeCompare('secret-value', 'secret-value')).toBe(true)
  })

  it('다른 문자열(같은 길이)은 false를 반환한다', () => {
    expect(safeCompare('secret-value', 'secret-valuf')).toBe(false)
  })

  it('길이가 다른 문자열은 false를 반환한다(timingSafeEqual 예외 없이)', () => {
    expect(safeCompare('short', 'much-longer-value')).toBe(false)
  })

  it('빈 문자열은 항상 false를 반환한다', () => {
    expect(safeCompare('', 'anything')).toBe(false)
    expect(safeCompare('anything', '')).toBe(false)
    expect(safeCompare('', '')).toBe(false)
  })
})

describe('requireUser', () => {
  it('세션이 없으면 401을 반환한다', async () => {
    const supabase = { auth: { getUser: async () => ({ data: { user: null } }) } }
    const result = await requireUser(supabase)
    expect(result).toEqual({ ok: false, status: 401, error: '인증이 필요합니다' })
  })

  it('세션이 있으면 user를 그대로 반환한다', async () => {
    const fakeUser = { id: 'u1', user_metadata: { role: 'agency' } }
    const supabase = { auth: { getUser: async () => ({ data: { user: fakeUser } }) } }
    const result = await requireUser(supabase)
    expect(result).toEqual({ ok: true, user: fakeUser })
  })
})

describe('isPrivilegedRole', () => {
  it('center와 admin 역할을 모두 특권 역할로 인정한다', () => {
    expect(isPrivilegedRole('center')).toBe(true)
    expect(isPrivilegedRole('admin')).toBe(true)
  })

  it('agency, viewer, public, 미할당 값은 특권 역할이 아니다', () => {
    expect(isPrivilegedRole('agency')).toBe(false)
    expect(isPrivilegedRole('viewer')).toBe(false)
    expect(isPrivilegedRole('public')).toBe(false)
    expect(isPrivilegedRole(null)).toBe(false)
    expect(isPrivilegedRole(undefined)).toBe(false)
    expect(isPrivilegedRole('')).toBe(false)
  })
})
