import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { accessOf } from '@/lib/auth/access'
import DashboardNav from './components/DashboardNav'

// Always per-request (auth cookies). Declared explicitly so the build doesn't try
// to prerender it and log the cookies() bailout as "Supabase unreachable".
export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Dashboard | Federico Bellezza',
  description: 'Dashboard privata per la gestione delle automazioni',
}

export default async function DashboardLayout({ children }) {
  let user = null
  let connectionError = false

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.getUser()
    user = data?.user ?? null
    if (error && (error.name === 'AuthRetryableFetchError' || error.status === 0 || error.status >= 500)) {
      throw error
    }
  } catch (e) {
    console.error('Supabase unreachable in dashboard layout:', e?.message)
    connectionError = true
  }

  if (connectionError) {
    return (
      <div className="min-h-screen dashboard-theme bg-[var(--dashboard-bg)] flex items-center justify-center px-4">
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-600">
          Non è stato possibile collegarsi a Supabase
        </div>
      </div>
    )
  }

  if (!user) {
    redirect('/login')
  }

  // Users of the fiscal section only get no top bar: their section has its own menu and logout.
  // --dash-nav-h tells the sections how tall the bar is (61px, or none).
  const showNav = accessOf(user.email) === 'owner'

  return (
    <div
      className="min-h-screen dashboard-theme bg-[var(--dashboard-bg)]"
      style={{ '--dash-nav-h': showNav ? '61px' : '0px' }}
    >
      {showNav && <DashboardNav user={user} access="owner" />}
      <main className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  )
}
