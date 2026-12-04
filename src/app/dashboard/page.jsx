import { redirect } from 'next/navigation'
import { FISCALE_HOME } from '@/lib/auth/access'

// La dashboard oggi ha una sola sezione: il Fiscale.
export default function DashboardPage() {
  redirect(FISCALE_HOME)
}
