import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Header from '@/components/layout/Header'
import SubmissionClient from '@/components/submission/SubmissionClient'

export default async function SubmissionPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user && process.env.NEXT_PUBLIC_AUTH_DISABLED !== 'true') redirect('/login')
  const role     = (user?.app_metadata?.role as string | undefined) ?? 'viewer'
  const tenantId = (user?.app_metadata?.tenant_id as string | undefined) ?? ''
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <Header userEmail={user?.email} role={role} />
      <main className="max-w-7xl mx-auto px-4 py-6">
        <SubmissionClient role={role} tenantId={tenantId} />
      </main>
    </div>
  )
}
