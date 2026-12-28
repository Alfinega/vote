'use client'
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from 'react'
import type { State } from '@/lib/run'

type Action = (state: State, form: FormData) => Promise<State>

/** Keeps what was typed when something is wrong, says what happened, and works with scripts off. */
export function ActionForm({ action, submit, children, confirm, look = 'btn-primary', className = 'stack', reset }: {
  action: Action; submit: string; children?: ReactNode; confirm?: string; look?: string; className?: string; reset?: boolean
}) {
  const [state, run, pending] = useActionState(action, null)
  const form = useRef<HTMLFormElement>(null), said = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (state?.ok && reset) form.current?.reset()
    if (state?.error || state?.secret) said.current?.scrollIntoView({ block: 'nearest' })
  }, [state, reset])
  return (
    <form ref={form} action={run} className={className} onSubmit={(e) => {
      e.preventDefault()
      if (confirm && !window.confirm(confirm)) return
      const data = new FormData(e.currentTarget)
      startTransition(() => run(data))
    }}>
      {children}
      <button className={look} disabled={pending}>{pending ? 'One moment' : submit}</button>
      <div ref={said} role="status" className="said">
        {state?.error && <p className="bad">{state.error}</p>}
        {state?.ok && <p className="good">{state.ok}{state.secret && <><br /><span className="secret">{state.secret}</span></>}</p>}
      </div>
    </form>
  )
}
export const PrintButton = ({ children }: { children: ReactNode }) => <button type="button" className="btn-primary" onClick={() => window.print()}>{children}</button>
