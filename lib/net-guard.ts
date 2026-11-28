import { lookup } from 'dns/promises'
import { BlockList, isIP } from 'net'

/**
 * 사용자가 입력한 주소(수집 소스·커넥터·웹훅)로 서버가 접속하기 전에
 * 내부망·루프백·클라우드 메타데이터 주소를 막는다 (SSRF 방지).
 * IPv4 매핑 IPv6(::ffff:a.b.c.d)는 BlockList가 IPv4 규칙으로 함께 판정한다.
 */
const blocked = new BlockList()
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, prefix, 'ipv4')
for (const [net, prefix] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10]] as const) {
  blocked.addSubnet(net, prefix, 'ipv6')
}

export const BLOCKED_HOST_MESSAGE = '내부망·사설 주소로는 연결할 수 없습니다'

// shortcut: 검사 후 실제 접속 시 DNS를 다시 해석하므로 DNS 리바인딩은 막지 못한다. 서버 egress 방화벽을 둘 수 있으면 그쪽으로 옮길 것.
export async function assertPublicHost(host: string): Promise<void> {
  const h = host.replace(/^\[|\]$/g, '')
  const addrs = isIP(h) ? [{ address: h, family: isIP(h) }] : await lookup(h, { all: true })
  for (const a of addrs) {
    if (blocked.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4')) throw new Error(BLOCKED_HOST_MESSAGE)
  }
}

const MAX_REDIRECTS = 5

/** fetch와 같지만 매 요청·리다이렉트마다 대상 주소를 검사한다 (외부→내부 리다이렉트 우회 차단). */
export async function safeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let target = url
  for (let hop = 0; ; hop++) {
    const u = new URL(target)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('http·https 주소만 허용합니다')
    await assertPublicHost(u.hostname)
    const res = await fetch(target, { ...init, redirect: 'manual' })
    const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
    if (!location) return res
    if (hop >= MAX_REDIRECTS) throw new Error('리다이렉트가 너무 많습니다')
    target = new URL(location, target).toString()
  }
}
