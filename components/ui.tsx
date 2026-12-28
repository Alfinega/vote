import type { ReactNode } from 'react'

type FieldProps = { label: string; name: string; value?: string | number | null; hint?: string; type?: string; required?: boolean; max?: number; min?: number; autoComplete?: string; className?: string }
export function Field({ label, name, value, hint, max, min, type = 'text', className = '', ...rest }: FieldProps) {
  return (
    <label className="field"><span>{label}</span>
      <input className={`input ${className}`} name={name} type={type} defaultValue={value ?? ''} {...(type === 'number' ? { min, max } : { maxLength: max })} {...rest} />
      {hint && <small>{hint}</small>}
    </label>
  )
}
export type Option = [string, string]
export function Select({ label, name, value, hint, children }: { label: string; name: string; value?: string | null; hint?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span><select className="input" name={name} defaultValue={value ?? ''}>{children}</select>{hint && <small>{hint}</small>}</label>
}
export const Meter = ({ done, of }: { done: number; of: number }) => <span className="meter" aria-hidden="true"><span style={{ width: `${of ? Math.round((100 * done) / of) : 0}%` }} /></span>
export const percent = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : '0%')
export type Search = Promise<Record<string, string | string[] | undefined>>
export const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''
export const int = (v: string | string[] | undefined) => { const n = Number(first(v)); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : undefined }
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Kampala', ...o })
export const when = (d: Date | null) => (d ? fmt({ weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(d) : 'Not set')
export const clock = (d: Date) => fmt({ hour: 'numeric', minute: '2-digit', hour12: true }).format(d)
/** A date as a datetime-local box wants it, in Kampala time. */
export const localValue = (d: Date | null) => (d ? new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 16) : '')
