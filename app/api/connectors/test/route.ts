import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { validateConnectorConfig } from '@/lib/connectors/types'
import { checkPostgres, checkSftp, checkApi } from '@/lib/connectors/server'
import { isPrivilegedRole } from '@/lib/api/auth'

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ ok: false, message: '인증이 필요합니다' }, { status: 401 })
  }
  // 연결 시험은 수집·커넥터를 등록할 수 있는 역할만 (서버가 임의 주소로 접속하므로)
  const role = user.app_metadata?.role as string | undefined
  if (!isPrivilegedRole(role) && role !== 'agency') {
    return NextResponse.json({ ok: false, message: '연결 시험 권한이 없습니다' }, { status: 403 })
  }

  const body = await request.json()
  const validated = validateConnectorConfig(body)
  if (!validated.success) {
    return NextResponse.json({ ok: false, message: validated.error }, { status: 400 })
  }

  const config = validated.config
  switch (config.type) {
    case 'postgres':
      return NextResponse.json(await checkPostgres(config))
    case 'sftp':
      return NextResponse.json(await checkSftp(config))
    case 'api':
      return NextResponse.json(await checkApi(config))
    default:
      return NextResponse.json({ ok: false, message: '지원하지 않는 커넥터 유형입니다' }, { status: 400 })
  }
}
