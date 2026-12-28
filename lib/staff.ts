import { randomInt } from 'node:crypto'
import { getAuth, type Actor } from './auth'
import { one, pool, rows, UserError } from './db'
import type { Role } from './roles'

export type StaffRow = { id: string; name: string; email: string; role: Role; banned: boolean; must_change_password: boolean }
export const listStaff = () => rows<StaffRow>(
  `select u.id, u.name, u.email, u.role, coalesce(u.banned, false) banned, coalesce(s.must_change_password, false) must_change_password
   from voting."user" u left join voting.staff s on s.user_id = u.id order by coalesce(u.banned, false), lower(u.name)`)
const log = (actor: Actor | null, action: string, detail: string) => one('select voting.log($1, $2, null, $3)', [actor?.id ?? null, action, detail])

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'
const startingPassword = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-')

/** Returns a starting password, shown once and stored only as a hash. */
export async function createStaff(actor: Actor | null, input: { name: string; email: string; role: Role }) {
  const password = startingPassword()
  const { user } = await getAuth().api.createUser({ body: { ...input, password, role: input.role as 'admin' } })
    .catch((e) => { if (/exist/i.test(String(e?.message)) || e?.code === '23505') throw new UserError('Someone already has an account with that email.'); throw e })
  await pool().query('insert into voting.staff (user_id) values ($1)', [user.id])
  await log(actor, 'staff.create', `${input.name}, ${input.role}`)
  return { id: user.id, password }
}
export async function resetPassword(actor: Actor, userId: string) {
  const user = await one<{ name: string }>('select name from voting."user" where id = $1', [userId])
  if (!user) throw new UserError('That account no longer exists.')
  const ctx = await getAuth().$context, password = startingPassword()
  await ctx.internalAdapter.updatePassword(userId, await ctx.password.hash(password))
  await ctx.internalAdapter.deleteUserSessions(userId)
  await pool().query('insert into voting.staff (user_id) values ($1) on conflict (user_id) do update set must_change_password = true', [userId])
  await log(actor, 'staff.reset-password', user.name)
  return password
}
export async function changeStaff(actor: Actor, userId: string, change: { role: Role } | { banned: boolean }) {
  if (userId === actor.id) throw new UserError('You can’t change your own access. Ask another returning officer.')
  const u = 'role' in change
    ? await one<{ name: string }>('update voting."user" set role = $2, "updatedAt" = now() where id = $1 returning name', [userId, change.role])
    : await one<{ name: string }>('update voting."user" set banned = $2, "updatedAt" = now() where id = $1 returning name', [userId, change.banned])
  if (!u) throw new UserError('That account no longer exists.')
  await pool().query('delete from voting.session where "userId" = $1', [userId])
  await log(actor, 'staff.change', `${u.name}: ${'role' in change ? change.role : change.banned ? 'switched off' : 'switched on'}`)
}
