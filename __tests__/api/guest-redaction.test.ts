/** 공개 체험 게스트에게 연결 정보·오류 원문·승인 전 원본을 내보내지 않는지 */
const mockReader = { db: null as unknown, user: null, seeAll: true, guest: true }

jest.mock('@/lib/api/reader', () => ({ getReader: jest.fn(async () => mockReader) }))
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn(), createServiceClient: jest.fn() }))

function fakeDb(tables: Record<string, unknown>) {
  return {
    from: (t: string) => {
      const result = { data: tables[t], error: null, count: Array.isArray(tables[t]) ? (tables[t] as unknown[]).length : 0 }
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'order', 'eq', 'in', 'range', 'limit']) c[m] = () => c
      c.maybeSingle = async () => result
      c.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej)
      return c
    },
  }
}

import { GET as collectGet } from '@/app/api/collect/route'
import { GET as logsGet } from '@/app/api/collect/logs/route'
import { GET as submissionGet } from '@/app/api/submission/route'

describe('게스트 가림', () => {
  it('수집 소스: URL 질의문자열·키 이름·파라미터·커넥터 설정 제거', async () => {
    mockReader.db = fakeDb({
      collection_sources: [{ source_id: 's1', title: '버스', url: 'https://api.example.go.kr/bus?serviceKey=SECRET', auth_key: 'serviceKey', query_params: { serviceKey: 'SECRET' }, request_body: null, connector_config: { host: 'db' } }],
      collection_jobs: [],
    })
    const body = await (await collectGet()).json()
    expect(body[0]).toMatchObject({ source_id: 's1', url: 'https://api.example.go.kr/bus', auth_key: null, query_params: null, connector_config: null })
    expect(JSON.stringify(body)).not.toContain('SECRET')
  })

  it('수집 로그: 오류 원문 제거', async () => {
    mockReader.db = fakeDb({ collection_logs: [{ log_id: 'l1', status: 'error', error_msg: 'HTTP 500: key=SECRET' }] })
    const body = await (await logsGet(new Request('http://x/api/collect/logs'))).json()
    expect(body.rows[0]).toMatchObject({ log_id: 'l1', error_msg: null })
  })

  it('제출 목록: 기관 지정 없이도 전체 목록(게스트는 소속 기관이 없음)', async () => {
    mockReader.db = fakeDb({ submissions: [{ submission_id: 'sub1', status: 'approved' }] })
    const res = await submissionGet(new Request('http://x/api/submission?tenant_id='))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ submission_id: 'sub1', status: 'approved' }])
  })
})
