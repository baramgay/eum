import { isPrivilegedRole } from '@/lib/api/auth'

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
