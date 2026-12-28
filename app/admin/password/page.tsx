import { redirect } from 'next/navigation'
import { ActionForm } from '@/components/form'
import { Field } from '@/components/ui'
import { currentActor } from '@/lib/auth'
import { changePassword, signOut } from '../actions'

export default async function Password() {
  const actor = await currentActor()
  if (!actor) redirect('/admin/login')
  return (
    <main className="booth"><div className="card stack">
      <h1>Choose your own password</h1>
      {actor.mustChangePassword ? <p>You signed in with a starting password. Replace it before you go on.</p> : <p><a href="/admin">Back to elections</a></p>}
      <ActionForm action={changePassword} submit="Change password" look="btn-primary wide">
        <input type="hidden" name="username" autoComplete="username" value={actor.email} readOnly />
        <Field label="Password you have now" name="current" type="password" required autoComplete="current-password" />
        <Field label="New password" name="next" type="password" required autoComplete="new-password" hint="At least 12 characters. Three or four unrelated words work well." />
        <Field label="New password again" name="again" type="password" required autoComplete="new-password" />
      </ActionForm>
      <form action={signOut}><button className="btn-ghost">Sign out</button></form>
    </div></main>
  )
}
