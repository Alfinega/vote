import Image from 'next/image'
import { NavLinks } from '@/components/NavLinks'
import { requireActor } from '@/lib/auth'
import { school } from '@/lib/elections'
import { ROLE_NAMES } from '@/lib/roles'
import { signOut } from '../actions'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor(), { name } = await school()
  const links: [string, string][] = [['/admin', 'Elections'], ['/admin/students', 'Students'], ...(actor.role === 'admin' ? [['/admin/staff', 'Staff'], ['/admin/activity', 'Activity']] as [string, string][] : []), ['/vote', 'Voting booth']]
  return (
    <div className="shell">
      <aside className="side">
        <a className="brand" href="/admin"><Image src="/logo.jpg" alt="" width={44} height={44} /><span>{name}</span></a>
        <NavLinks links={links} />
        <div className="me"><span>{actor.name}<br />{ROLE_NAMES[actor.role]}</span><a href="/admin/password">Change password</a><form action={signOut}><button>Sign out</button></form></div>
      </aside>
      <main className="main">{children}</main>
    </div>
  )
}
