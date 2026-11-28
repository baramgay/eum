import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isAuthDisabled } from '@/lib/auth-mode'

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return isAuthDisabled() ? NextResponse.json([]) : NextResponse.json({ error: '인증이 필요합니다' }, { status: 401 })

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data ?? [])
}

export async function PATCH(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다' }, { status: 401 })

  const body = await req.json().catch(() => ({})) as { id?: string; read?: boolean; all?: boolean }

  if (body.all) {
    const { error } = await supabase
      .from('notifications')
      .update({ read: body.read ?? true })
      .eq('user_id', user.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (!body.id) {
    return NextResponse.json({ error: 'id 또는 all이 필요합니다' }, { status: 400 })
  }

  const { error } = await supabase
    .from('notifications')
    .update({ read: body.read ?? true })
    .eq('id', body.id)
    .eq('user_id', user.id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
