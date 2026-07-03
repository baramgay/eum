/**
 * @jest-environment node
 */
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'

import { GET } from '@/app/api/tenants/route'
import { createClient } from '@/lib/supabase/server'

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(),
}))

function buildClient(role: string | undefined) {
  const selectMock = jest.fn().mockReturnThis()
  const orderMock = jest.fn().mockReturnThis()
  const client = {
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: { id: 'u1', user_metadata: { role } } },
      }),
    },
    from: jest.fn().mockReturnValue({
      select: selectMock,
      order: orderMock,
      then: (resolve: (v: { data: unknown[] }) => unknown) =>
        Promise.resolve({ data: [] }).then(resolve),
    }),
    _selectMock: selectMock,
  }
  return client
}

describe('GET /api/tenants', () => {
  it('center 역할은 status/reject_reason/notes를 포함한 전체 컬럼을 조회한다', async () => {
    const client = buildClient('center')
    ;(createClient as jest.Mock).mockResolvedValue(client)
    await GET()
    expect(client._selectMock).toHaveBeenCalledWith(
      expect.stringContaining('reject_reason'),
    )
  })

  it('admin 역할도 center와 동일하게 전체 컬럼을 조회한다', async () => {
    const client = buildClient('admin')
    ;(createClient as jest.Mock).mockResolvedValue(client)
    await GET()
    expect(client._selectMock).toHaveBeenCalledWith(
      expect.stringContaining('reject_reason'),
    )
  })

  it('agency 역할은 status/reject_reason/notes 없이 공개 컬럼만 조회한다', async () => {
    const client = buildClient('agency')
    ;(createClient as jest.Mock).mockResolvedValue(client)
    await GET()
    expect(client._selectMock).toHaveBeenCalledWith(
      expect.not.stringContaining('reject_reason'),
    )
    expect(client._selectMock).toHaveBeenCalledWith(
      expect.stringContaining('tenant_id'),
    )
  })

  it('viewer 역할도 공개 컬럼만 조회한다', async () => {
    const client = buildClient('viewer')
    ;(createClient as jest.Mock).mockResolvedValue(client)
    await GET()
    expect(client._selectMock).toHaveBeenCalledWith(
      expect.not.stringContaining('notes'),
    )
  })
})
