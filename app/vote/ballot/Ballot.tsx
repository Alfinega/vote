'use client'
import { startTransition, useActionState, useRef, useState, type FormEvent } from 'react'
import { castBallot, type BallotState } from '../actions'

export type Post = { id: number; title: string; seats: number; candidates: { id: number; name: string; className: string; statement: string | null }[] }

const read = (form: HTMLFormElement) => {
  const out: Record<string, number[]> = {}
  for (const [k, v] of new FormData(form)) if (k.startsWith('post:') && v) (out[k.slice(5)] ??= []).push(Number(v))
  return out
}

/** Choose, check, cast. Choices stay on this device until the cast, and survive a dropped connection. */
export function Ballot({ posts }: { posts: Post[] }) {
  const [server, noScript] = useActionState(castBallot, null)
  const [local, setLocal] = useState<BallotState>(null)
  const [sending, setSending] = useState(false)
  const [picks, setPicks] = useState<Record<string, number[]>>({})
  const form = useRef<HTMLFormElement>(null), top = useRef<HTMLDivElement>(null)
  const now = local ?? server, chosen = now?.choices ?? {}, review = !!now?.review

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const step = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? 'review'
    const choices = read(e.currentTarget)
    if (step !== 'cast') { setLocal({ review: step === 'review', choices }); window.scrollTo(0, 0); top.current?.focus(); return }
    const data = new FormData(e.currentTarget)
    data.set('step', 'cast'); data.set('js', '1')
    setSending(true)
    startTransition(async () => {
      try {
        const r = await castBallot(null, data)
        if (r?.done) { window.location.assign('/vote/done'); return }
        setLocal({ ...r, review: true, choices })
      } catch {
        setLocal({ review: true, choices, error: 'No connection, so we don’t know yet whether your vote arrived. Stay on this page and press “Cast my vote” again. It can’t count twice.' })
      }
      setSending(false)
    })
  }

  return (
    <form ref={form} action={noScript} onSubmit={submit} className="paper">
      <div ref={top} tabIndex={-1} role="status" className="said" style={{ outline: 'none' }}>
        {now?.error && <p className="bad">{now.error}</p>}
        {review && !now?.error && <p className="good">Check your choices. Nothing is sent until you press “Cast my vote”.</p>}
      </div>
      {review && posts.map((p) => {
        const names = p.candidates.filter((c) => chosen[p.id]?.includes(c.id)).map((c) => c.name)
        return <section key={p.id} className="card post"><h2>{p.title}</h2><p className="check"><strong>{names.join(', ') || 'Left blank'}</strong></p></section>
      })}
      <div hidden={review}>
        {posts.map((p) => {
          const many = p.seats > 1, mine = picks[p.id] ?? chosen[p.id] ?? [], full = many && mine.length >= p.seats
          return (
            <fieldset key={p.id} className="card post">
              <legend>{p.title}</legend>
              <p className="soft">{many ? `Choose up to ${p.seats}` : 'Choose one'}</p>
              {p.candidates.map((c) => (
                <label key={c.id} className="choice">
                  <input type={many ? 'checkbox' : 'radio'} name={`post:${p.id}`} value={c.id} defaultChecked={mine.includes(c.id)} disabled={full && !mine.includes(c.id)}
                    onChange={() => form.current && setPicks(read(form.current))} />
                  <span className="face" aria-hidden="true">{c.name.charAt(0)}</span>
                  <span><strong>{c.name}</strong><span className="soft" style={{ padding: 0 }}>{c.className}{c.statement && `. ${c.statement}`}</span></span>
                </label>
              ))}
              {!many && <label className="choice"><input type="radio" name={`post:${p.id}`} value="" /><span>Leave this one blank</span></label>}
            </fieldset>
          )
        })}
      </div>
      <div className="paper-end"><div>
        {review
          ? <><button className="btn-ghost btn-outline" name="step" value="edit" disabled={sending}>Change something</button><button className="btn-primary" name="step" value="cast" disabled={sending}>{sending ? 'Sending' : 'Cast my vote'}</button></>
          : <button className="btn-primary" name="step" value="review">Check my choices</button>}
      </div></div>
    </form>
  )
}
