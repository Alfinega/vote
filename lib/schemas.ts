import { z } from 'zod'
import { ROLES } from './roles'

export const id = z.coerce.number().int().positive().max(2 ** 31 - 1)
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`).transform((v) => v || null)
export const KAMPALA = '+03:00'
/** The form's local time is always Kampala time, whatever the server or phone is set to. */
export const localTime = z.string().trim().refine((v) => !v || /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v), 'Choose a date and time')
  .transform((v) => (v ? new Date(`${v}:00${KAMPALA}`) : null)).refine((d) => !d || !Number.isNaN(d.getTime()), 'Choose a real date and time')

export const electionSchema = z.object({
  title: z.string().trim().min(3, 'Give the election a name').max(120),
  description: text(400), opens_at: localTime, closes_at: localTime,
  hide_below: z.coerce.number('Enter a number').int().min(5, 'This can’t be lower than 5').max(100),
}).refine((e) => !e.opens_at || !e.closes_at || e.closes_at > e.opens_at, 'Voting must close after it opens')

export const postSchema = z.object({
  title: z.string().trim().min(2, 'Name the post').max(80),
  group: z.string().regex(/^(school|level:.{1,20}|class:\d+|house:.{1,60})$/, 'Choose who votes for this post'),
  seats: z.coerce.number('Enter a number').int().min(1).max(10),
  candidate_sex: z.enum(['', 'M', 'F']).transform((v) => v || null),
  candidate_level: text(20),
}).transform(({ group, ...p }) => {
  const [scope, ...rest] = group.split(':'), value = rest.join(':')
  return { ...p, scope: scope as 'school' | 'level' | 'class' | 'house', scope_value: scope === 'level' || scope === 'house' ? value : null, scope_class: scope === 'class' ? Number(value) : null }
})
export const statement = text(160)
export const reason = z.string().trim().min(3, 'Give a reason. It goes in the activity log.').max(200)
export const staffSchema = z.object({
  name: z.string().trim().min(2, 'Enter the person’s name').max(120),
  email: z.email('Enter a real email address').trim().toLowerCase(),
  role: z.enum(ROLES),
})
export const passwordSchema = z.string().min(12, 'Use at least 12 characters').max(128)
export const choicesSchema = z.record(z.string().regex(/^\d{1,9}$/), z.array(z.number().int().positive()).max(10))
export const firstMessage = (e: z.ZodError) => e.issues[0]?.message ?? 'Check the form and try again'
