/**
 * @jest-environment node
 */
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'

import { NextRequest } from 'next/server'
import { POST } from '@/app/api/catalog/route'
import { createClient, createServiceClient } from '@/lib/supabase/server'

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(),
  createServiceClient: jest.fn(),
}))

function mockAuth(meta: { role?: string; tenant_id?: string } | null) {
  return {
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: meta ? { id: 'u1', app_metadata: meta } : null },
      }),
    },
  }
}

function mockService(existingTenant: string | null | undefined) {
  const upsert = jest.fn().mockResolvedValue({ error: null })
  const maybeSingle = jest.fn().mockResolvedValue({
    data: existingTenant === undefined ? null : { tenant_id: existingTenant },
  })
  const from = jest.fn().mockReturnValue({
    select: () => ({ eq: () => ({ maybeSingle }) }),
    upsert,
  })
  return { client: { from }, upsert }
}

function post(body: Record<string, unknown>) {
  return POST(new NextRequest('http://localhost/api/catalog', {
    method: 'POST',
    body: JSON.stringify(body),
  }))
}

describe('POST /api/catalog — 포털 등록 권한', () => {
  beforeEach(() => jest.clearAllMocks())

  it('인증 없음 → 401', async () => {
    ;(createClient as jest.Mock).mockResolvedValue(mockAuth(null))
    expect((await post({ title: 't' })).status).toBe(401)
  })

  it.each([undefined, 'viewer', 'public'])('역할 %s → 403', async (role) => {
    ;(createClient as jest.Mock).mockResolvedValue(mockAuth({ role }))
    const svc = mockService(undefined)
    ;(createServiceClient as jest.Mock).mockResolvedValue(svc.client)
    expect((await post({ title: 't' })).status).toBe(403)
    expect(svc.upsert).not.toHaveBeenCalled()
  })

  it('agency가 다른 기관 데이터셋을 덮어쓰려 하면 403', async () => {
    ;(createClient as jest.Mock).mockResolvedValue(mockAuth({ role: 'agency', tenant_id: '48121' }))
    const svc = mockService('48170')
    ;(createServiceClient as jest.Mock).mockResolvedValue(svc.client)
    expect((await post({ title: 't', dataset_id: 'ds_other' })).status).toBe(403)
    expect(svc.upsert).not.toHaveBeenCalled()
  })

  it('agency가 자기 기관 데이터셋을 다시 등록하면 200', async () => {
    ;(createClient as jest.Mock).mockResolvedValue(mockAuth({ role: 'agency', tenant_id: '48121' }))
    const svc = mockService('48121')
    ;(createServiceClient as jest.Mock).mockResolvedValue(svc.client)
    expect((await post({ title: 't', dataset_id: 'ds_mine' })).status).toBe(200)
    expect(svc.upsert).toHaveBeenCalledWith(expect.objectContaining({ dataset_id: 'ds_mine', tenant_id: '48121' }), { onConflict: 'dataset_id' })
  })

  it('agency 신규 등록 → 200, 자기 기관으로 저장', async () => {
    ;(createClient as jest.Mock).mockResolvedValue(mockAuth({ role: 'agency', tenant_id: '48121' }))
    const svc = mockService(undefined)
    ;(createServiceClient as jest.Mock).mockResolvedValue(svc.client)
    expect((await post({ title: 't' })).status).toBe(200)
    expect(svc.upsert).toHaveBeenCalledWith(expect.objectContaining({ tenant_id: '48121' }), { onConflict: 'dataset_id' })
  })

  it('center가 기관 데이터셋을 다시 등록해도 원래 기관 소유가 유지된다', async () => {
    ;(createClient as jest.Mock).mockResolvedValue(mockAuth({ role: 'center', tenant_id: 'center' }))
    const svc = mockService('48170')
    ;(createServiceClient as jest.Mock).mockResolvedValue(svc.client)
    expect((await post({ title: 't', dataset_id: 'ds_other' })).status).toBe(200)
    expect(svc.upsert).toHaveBeenCalledWith(expect.objectContaining({ tenant_id: '48170' }), { onConflict: 'dataset_id' })
  })
})
