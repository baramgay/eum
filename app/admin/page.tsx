import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Header from '@/components/layout/Header'
import AdminClient from '@/components/admin/AdminClient'
import { isPrivilegedRole } from '@/lib/api/auth'

export default async function AdminPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  if (!isPrivilegedRole(user.user_metadata?.role)) redirect('/')

  const { data: tenants } = await supabase
    .from('tenants')
    .select('tenant_id, name, gov_type, sgg_cd, onboarded, status, reject_reason, notes')
    .order('gov_type', { ascending: false })
    .order('name')

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <Header userEmail={user.email} role={user.user_metadata?.role} />
      <main className="max-w-7xl mx-auto px-4 py-6">
        <AdminClient initialTenants={tenants ?? []} />
      </main>
    </div>
  )
}
