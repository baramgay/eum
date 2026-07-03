import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const NEW_PASSWORD = process.env.TEST_USER_PASSWORD

const TEST_EMAILS = [
  'center@test.eum',
  'agency.changwon@test.eum',
  'agency.jinju@test.eum',
  'agency.gimhae@test.eum',
  'viewer@test.eum',
]

if (!SUPABASE_URL) { console.error('NEXT_PUBLIC_SUPABASE_URL(또는 SUPABASE_URL) 환경변수 필요'); process.exit(1) }
if (!SERVICE_ROLE_KEY) { console.error('SUPABASE_SERVICE_ROLE_KEY 환경변수 필요'); process.exit(1) }
if (!NEW_PASSWORD) { console.error('TEST_USER_PASSWORD 환경변수 필요'); process.exit(1) }

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const { data: { users }, error: listErr } = await admin.auth.admin.listUsers()
if (listErr) { console.error('유저 목록 조회 실패:', listErr.message); process.exit(1) }

for (const email of TEST_EMAILS) {
  const user = users.find(u => u.email === email)
  if (!user) {
    console.log(`⚠️  ${email} — 계정 없음 (건너뜀)`)
    continue
  }
  const { error } = await admin.auth.admin.updateUserById(user.id, { password: NEW_PASSWORD })
  if (error) {
    console.log(`❌  ${email} — 실패: ${error.message}`)
  } else {
    console.log(`✅  ${email} — 비밀번호 변경 완료`)
  }
}
