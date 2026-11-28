const mockGetUser = jest.fn()
const mockSession = { auth: { getUser: mockGetUser } }
const mockService = { kind: 'service' }

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(async () => mockSession),
  createServiceClient: jest.fn(async () => mockService),
}))
jest.mock('@/lib/auth-mode', () => ({ isAuthDisabled: jest.fn() }))

import { getReader } from '@/lib/api/reader'
import { isAuthDisabled } from '@/lib/auth-mode'

const authDisabled = isAuthDisabled as jest.Mock

function signedIn(role?: string, tenant_id?: string) {
  mockGetUser.mockResolvedValue({ data: { user: { id: 'u1', app_metadata: { role, tenant_id } } } })
}

describe('getReader', () => {
  beforeEach(() => {
    mockGetUser.mockResolvedValue({ data: { user: null } })
    authDisabled.mockReturnValue(false)
  })

  it('center 로그인: 세션 클라이언트로 전체 조회', async () => {
    signedIn('center', 'gn')
    const r = await getReader()
    expect(r).toMatchObject({ db: mockSession, seeAll: true, guest: false, role: 'center', tenantId: 'gn' })
  })

  it('기관 로그인: 자기 기관만(seeAll=false)', async () => {
    signedIn('agency', 'changwon')
    const r = await getReader()
    expect(r).toMatchObject({ db: mockSession, seeAll: false, guest: false, tenantId: 'changwon' })
  })

  it('공개 모드 비로그인: 서비스 롤 게스트', async () => {
    authDisabled.mockReturnValue(true)
    const r = await getReader()
    expect(r).toMatchObject({ db: mockService, user: null, seeAll: true, guest: true })
  })

  it('인증 모드 비로그인: null', async () => {
    expect(await getReader()).toBeNull()
  })
})
