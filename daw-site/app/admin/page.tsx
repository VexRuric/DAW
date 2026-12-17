import AdminDashboard from './AdminDashboard'
import AdminShell from './AdminShell'

// The redesigned shell is the default. /admin?legacy=1 opens the old sidebar dashboard.
// /admin?ws=shows&tab=match-setup opens a specific screen, so refresh and Back keep your place.
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ legacy?: string; ws?: string; tab?: string }> }) {
  const sp = await searchParams
  if (sp.legacy === '1') return <AdminDashboard />
  return <AdminShell initialWs={sp.ws || 'home'} initialTab={sp.tab || ''} />
}
