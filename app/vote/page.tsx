import Image from 'next/image'
import { ActionForm } from '@/components/form'
import { clock } from '@/components/ui'
import { currentVoter } from '@/lib/auth'
import { school } from '@/lib/elections'
import { enterCode } from './actions'

export default async function Booth() {
  const [{ name }, voter] = await Promise.all([school(), currentVoter()])
  return (
    <main className="booth">
      <Image className="crest" src="/logo.jpg" alt="" width={84} height={84} priority />
      <div><h1>Cast your vote</h1><p style={{ textAlign: 'center' }}>{name}</p></div>
      {voter?.state === 'voting' && (
        <div className="card stack">
          <h2>{voter.name} hasn’t finished voting</h2>
          <p>Is that you? Go back to your ballot. You have until {clock(voter.expires_at)}.</p>
          <a className="btn-primary" href="/vote/ballot">Go back to my ballot</a>
        </div>
      )}
      <div className="card">
        <ActionForm action={enterCode} submit="Open my ballot" look="btn-primary wide">
          <label className="field"><span>The code on your slip</span>
            <input className="input code" name="code" maxLength={12} placeholder="ABCD 2345" required autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
            <small>8 letters and numbers. It works once, so have a minute ready to vote.</small>
          </label>
        </ActionForm>
      </div>
      <p>No slip, or a code that doesn’t work? Go to the election desk.</p>
      <a href="/admin">Staff sign in</a>
    </main>
  )
}
