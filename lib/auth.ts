import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { betterAuth } from 'better-auth'
import { nextCookies } from 'better-auth/next-js'
import { admin } from 'better-auth/plugins'
import { hashToken } from './codes'
import { one, pool, UserError } from './db'
import { env, siteUrl } from './env'
import type { Role } from './roles'

// Better Auth's tables are found through the voting_app role's own search path, which is the voting schema.
const build = () => betterAuth({
  secret: env().BETTER_AUTH_SECRET,
  baseURL: siteUrl(),
  database: pool(),
  telemetry: { enabled: false },
  // There is no /api/auth route: accounts are only reached through this app's own server actions.
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12, maxPasswordLength: 128 },
  session: { expiresIn: 60 * 60 * 10, disableSessionRefresh: true },
  advanced: { useSecureCookies: siteUrl().startsWith('https'), cookiePrefix: 'voting' },
  plugins: [admin({ defaultRole: 'teacher', adminRoles: ['admin'] }), nextCookies()],
})
let instance: ReturnType<typeof build> | undefined
export const getAuth = () => (instance ??= build())

export type Actor = { id: string; name: string; email: string; role: Role; mustChangePassword: boolean }

export const currentActor = cache(async (): Promise<Actor | null> => {
  const h = await headers()
  if (!h.get('cookie')?.includes('voting.session')) return null
  const session = await getAuth().api.getSession({ headers: h })
  if (!session || session.user.banned) return null
  const s = await one<{ must_change_password: boolean }>('select must_change_password from voting.staff where user_id = $1', [session.user.id])
  const { id, name, email, role } = session.user
  return { id, name, email, role: role as Role, mustChangePassword: s?.must_change_password ?? false }
})

/** For pages: sends people to sign in, or shows "not found" for what isn't theirs. */
export async function requireActor(...roles: Role[]) {
  const actor = await currentActor()
  if (!actor) redirect('/admin/login')
  if (actor.mustChangePassword) redirect('/admin/password')
  if (roles.length && !roles.includes(actor.role)) notFound()
  return actor
}
/** For actions: the same check on every change, whatever the page showed. */
export async function actorFor(...roles: Role[]) {
  const actor = await currentActor()
  if (!actor) throw new UserError('You’ve been signed out. Sign in again, then retry.')
  if (actor.mustChangePassword) throw new UserError('Choose your own password first.')
  if (roles.length && !roles.includes(actor.role)) throw new UserError('Your account can’t do that.')
  return actor
}

// Students: a random token in the browser, only its hash in the database.
const secure = () => siteUrl().startsWith('https')
export const voterCookie = () => (secure() ? '__Host-ballot' : 'ballot')
export const deviceCookie = () => (secure() ? '__Host-device' : 'device')
export const cookieOptions = (maxAge: number) => ({ httpOnly: true, secure: secure(), sameSite: 'strict' as const, path: '/', maxAge })

export type Voter = { state: 'voting' | 'voted' | 'closed' | 'expired'; election_id: number; title: string; name: string | null; class_name: string | null; expires_at: Date; token: Buffer }
export const currentVoter = cache(async (): Promise<Voter | null> => {
  const token = (await cookies()).get(voterCookie())?.value
  if (!token) return null
  const hash = hashToken(token)
  const v = await one<Omit<Voter, 'token'>>('select * from voting.voter($1)', [hash])
  return v ? { ...v, token: hash } : null
})

/** One school often shares one address, so this is only ever used for loose, counted limits. */
export async function network() {
  const h = await headers()
  if (process.env.VERCEL) return h.get('x-vercel-forwarded-for') ?? h.get('x-forwarded-for') ?? 'unknown'
  return process.env.BEHIND_PROXY === '1' ? h.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'unknown' : 'local'
}
