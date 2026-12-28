'use client'
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react'
import type { SlipState } from '@/app/admin/actions'
import { PrintButton } from '@/components/form'
import { when } from '@/components/ui'
import type { DeskRow } from '@/lib/elections'

const STATES = { none: 'No code', ready: 'Code not used yet', signed_in: 'Signed in, not voted', voted: 'Voted' }

export function Desk({ className, open, list, action }: { className: string; open: boolean; list: DeskRow[]; action: (s: SlipState, f: FormData) => Promise<SlipState> }) {
  const [state, run, pending] = useActionState(action, null)
  const [who, setWho] = useState<number | null>(null)
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => { if (state) { setWho(null); top.current?.scrollIntoView({ block: 'start' }) } }, [state])
  const count = (s: DeskRow['state']) => list.filter((x) => x.state === s).length, missing = count('none'), unused = count('ready')
  const send = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => run(f)) }
  return (
    <>
      <div ref={top} role="status" className="said no-print">{state?.error && <p className="bad">{state.error}</p>}</div>
      {state?.slips && (
        <section className="stack">
          <div className="card pad stack no-print"><h2>{state.slips.length === 1 ? 'One slip' : `${state.slips.length} slips`} ready to print</h2>
            <p><strong>Print now.</strong> These codes are shown this once and aren’t saved. If you leave this page before printing, make them again.</p>
            <PrintButton>Print the slips</PrintButton></div>
          <div className="slips">{state.slips.map((s) => (
            <article key={s.code} className="slip">
              <p>{state.school}. {state.election}</p>
              <p className="who">{s.name}</p><p>{state.className}{s.admission_no && `, ${s.admission_no}`}</p>
              <p className="slipcode">{s.code.slice(0, 4)} {s.code.slice(4)}</p>
              <p>Go to <strong>{state.address}</strong> and type this code.</p>
              <p>Voting: {when(new Date(state.opens!))} to {when(new Date(state.closes!))}.</p>
              <p>It works once, and only for you. Don’t share it. Lost it? Go to the election desk.</p>
            </article>
          ))}</div>
        </section>
      )}
      <section className="card pad stack no-print">
        <h2>{className}</h2>
        {!open && <p className="note">Voting has closed, so no more codes can be made.</p>}
        {open && missing > 0 && <form action={run} onSubmit={send}><button className="btn-primary" disabled={pending}>{pending ? 'Making codes' : `Make codes for the ${missing} without one`}</button></form>}
        {open && missing === 0 && <p>Everyone in {className} has a code.</p>}
        {open && unused > 0 && (
          <details><summary>Slips lost or not printed?</summary>
            <form action={run} onSubmit={send} className="stack"><input type="hidden" name="again" value="1" />
              <p>This makes new codes for the {unused + missing} who haven’t signed in. Their old slips stop working.</p>
              <label className="field"><span>Why?</span><input className="input" name="reason" required minLength={3} maxLength={200} /></label>
              <button className="btn-ghost btn-outline" disabled={pending}>Replace unused codes</button></form></details>
        )}
      </section>
      <section className="card tablewrap no-print"><table>
        <thead><tr><th>Student</th><th>Admission no.</th><th>State</th><th /></tr></thead>
        <tbody>{list.map((s) => (
          <tr key={s.student_id}><td>{s.name}</td><td>{s.admission_no}</td><td><span className={`badge ${s.state}`}>{STATES[s.state]}</span></td>
            <td>{open && s.state !== 'voted' && s.state !== 'none' && (who === s.student_id ? (
              <form action={run} onSubmit={send} className="row"><input type="hidden" name="student" value={s.student_id} />
                <input className="input" style={{ width: '12rem' }} name="reason" aria-label={`Why does ${s.name} need a new code?`} placeholder="Reason" required minLength={3} maxLength={200} autoFocus />
                <button className="btn-primary small" disabled={pending}>Make new code</button><button type="button" className="btn-ghost small" onClick={() => setWho(null)}>Keep the old one</button></form>
            ) : <button type="button" className="btn-ghost btn-outline small" onClick={() => setWho(s.student_id)}>New code</button>)}</td></tr>
        ))}</tbody>
      </table></section>
    </>
  )
}
