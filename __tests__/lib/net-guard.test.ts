/**
 * @jest-environment node
 */
import { assertPublicHost, safeFetch, BLOCKED_HOST_MESSAGE } from '@/lib/net-guard'

describe('assertPublicHost', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.5', '192.168.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '::1', '[::1]', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', 'localhost',
  ])('내부 주소 %s 차단', async (host) => {
    await expect(assertPublicHost(host)).rejects.toThrow(BLOCKED_HOST_MESSAGE)
  })

  it.each(['8.8.8.8', '2001:4860:4860::8888', '::ffff:8.8.8.8'])('공인 주소 %s 허용', async (host) => {
    await expect(assertPublicHost(host)).resolves.toBeUndefined()
  })
})

describe('safeFetch', () => {
  const realFetch = global.fetch
  afterEach(() => { global.fetch = realFetch })

  function res(status: number, location?: string) {
    return { status, headers: new Headers(location ? { location } : {}) } as Response
  }

  it('내부 주소는 요청 전에 차단', async () => {
    global.fetch = jest.fn()
    await expect(safeFetch('http://127.0.0.1:5432/')).rejects.toThrow(BLOCKED_HOST_MESSAGE)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('http·https 외 프로토콜 차단', async () => {
    global.fetch = jest.fn()
    await expect(safeFetch('file:///etc/passwd')).rejects.toThrow('http·https')
  })

  it('외부 → 내부 리다이렉트 차단', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce(res(302, 'http://169.254.169.254/latest/meta-data'))
    await expect(safeFetch('http://8.8.8.8/')).rejects.toThrow(BLOCKED_HOST_MESSAGE)
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('외부 → 외부 리다이렉트는 따라간다', async () => {
    global.fetch = jest.fn()
      .mockResolvedValueOnce(res(301, '/v2'))
      .mockResolvedValueOnce(res(200))
    const r = await safeFetch('http://8.8.8.8/v1', { method: 'GET' })
    expect(r.status).toBe(200)
    expect((global.fetch as jest.Mock).mock.calls[1][0]).toBe('http://8.8.8.8/v2')
    expect((global.fetch as jest.Mock).mock.calls[1][1]).toMatchObject({ method: 'GET', redirect: 'manual' })
  })

  it('리다이렉트 반복은 5회에서 중단', async () => {
    global.fetch = jest.fn().mockResolvedValue(res(302, 'http://8.8.8.8/loop'))
    await expect(safeFetch('http://8.8.8.8/')).rejects.toThrow('리다이렉트')
  })
})
