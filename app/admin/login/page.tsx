import Image from 'next/image'
import { redirect } from 'next/navigation'
import { ActionForm } from '@/components/form'
import { Field } from '@/components/ui'
import { currentActor } from '@/lib/auth'
import { school } from '@/lib/elections'
import { signIn } from '../actions'

export default async function Login() {
  if (await currentActor()) redirect('/admin')
  return (
    <main className="booth">
      <Image className="crest" src="/logo.jpg" alt="" width={84} height={84} priority />
      <div><h1>Election staff</h1><p style={{ textAlign: 'center' }}>{(await school()).name}</p></div>
      <div className="card"><ActionForm action={signIn} submit="Sign in" look="btn-primary wide">
        <Field label="Email" name="email" type="email" required autoComplete="username" />
        <Field label="Password" name="password" type="password" required autoComplete="current-password" />
      </ActionForm></div>
      <a href="/vote">Students: enter your voting code here</a>
    </main>
  )
}
