'use server'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { actorFor, currentActor, getAuth, network } from '@/lib/auth'
import { bucket } from '@/lib/codes'
import { one, pool, UserError } from '@/lib/db'
import { deskList, getElection, issueCodes, listClasses, school, type Slip } from '@/lib/elections'
import { siteUrl } from '@/lib/env'
import { attempt, fields, run, text, type State } from '@/lib/run'
import { electionSchema, id, localTime, passwordSchema, postSchema, reason, staffSchema, statement } from '@/lib/schemas'
import { ROLES, type Role } from '@/lib/roles'
import * as staff from '@/lib/staff'

const say = (actor: { id: string } | null, action: string, election: number | null, detail: string | null = null) =>
  one('select voting.log($1, $2, $3, $4)', [actor?.id ?? null, action, election, detail])

// Signing in and out

export async function signIn(_: State, f: FormData): Promise<State> {
  return run(async () => {
    const email = text(f, 'email').trim().toLowerCase(), e = `staff:e:${bucket(email)}`, n = `staff:n:${bucket(await network())}`
    const tries = await one<{ ok: boolean }>(`select voting.take_try($1, 8, '15 minutes') and voting.take_try($2, 60, '15 minutes') ok`, [e, n])
    if (!tries?.ok) throw new UserError('Too many wrong passwords. Wait 15 minutes, or ask a returning officer to reset yours.')
    try {
      await getAuth().api.signInEmail({ body: { email, password: text(f, 'password'), rememberMe: false }, headers: await headers() })
    } catch (err) {
      if ((err as { body?: { code?: string } }).body?.code === 'BANNED_USER') throw new UserError('This account is switched off. Speak to the returning officer.')
      if (typeof (err as { statusCode?: number }).statusCode !== 'number') throw err
      throw new UserError('That email and password don’t match an account.')
    }
    await one('select voting.give_back($1, $2)', [e, n])
    redirect('/admin')
  })
}
export async function signOut() {
  await getAuth().api.signOut({ headers: await headers() }).catch(() => null)
  redirect('/admin/login')
}
export async function changePassword(_: State, f: FormData): Promise<State> {
  return run(async () => {
    const actor = await currentActor()
    if (!actor) redirect('/admin/login')
    const next = passwordSchema.parse(f.get('next'))
    if (next !== f.get('again')) throw new UserError('The two new passwords don’t match.')
    if (next === f.get('current')) throw new UserError('Choose a password you haven’t used here before.')
    try {
      await getAuth().api.changePassword({ body: { currentPassword: text(f, 'current'), newPassword: next, revokeOtherSessions: true }, headers: await headers() })
    } catch { throw new UserError('Your current password isn’t right.') }
    await pool().query('update voting.staff set must_change_password = false where user_id = $1', [actor.id])
    await say(actor, 'staff.change-password', null)
    redirect('/admin')
  })
}

// Setting up an election

async function saveClasses(election: number, f: FormData) {
  const chosen = f.getAll('class').map((v) => id.parse(v))
  await pool().query('delete from voting.election_classes where election_id = $1 and class_id <> all($2)', [election, chosen])
  await pool().query('insert into voting.election_classes select $1, unnest($2::int[]) on conflict do nothing', [election, chosen])
}
export async function createElection(_: State, f: FormData): Promise<State> {
  return run(async () => {
    const actor = await actorFor('admin', 'teacher'), e = electionSchema.parse(fields(f))
    const made = await one<{ id: number }>('insert into voting.elections (title, description, opens_at, closes_at, hide_below, created_by) values ($1,$2,$3,$4,$5,$6) returning id',
      [e.title, e.description, e.opens_at, e.closes_at, e.hide_below, actor.id])
    await saveClasses(made!.id, f)
    await say(actor, 'election.create', made!.id, e.title)
    redirect(`/admin/elections/${made!.id}`)
  })
}
export async function saveElection(election: number, _: State, f: FormData): Promise<State> {
  return run(async () => {
    const actor = await actorFor('admin', 'teacher'), e = electionSchema.parse(fields(f))
    await pool().query('update voting.elections set title = $2, description = $3, opens_at = $4, closes_at = $5, hide_below = $6 where id = $1',
      [id.parse(election), e.title, e.description, e.opens_at, e.closes_at, e.hide_below])
    await saveClasses(election, f)
    await say(actor, 'election.edit', election)
  })
}
export async function deleteElection(election: number): Promise<void> {
  const actor = await actorFor('admin', 'teacher'), e = await getElection(id.parse(election))
  if (e?.status === 'draft') { await pool().query('delete from voting.elections where id = $1', [election]); await say(actor, 'election.delete', election, e.title) }
  redirect('/admin')
}
export async function addPost(election: number, _: State, f: FormData): Promise<State> {
  return run(async () => {
    const actor = await actorFor('admin', 'teacher'), p = postSchema.parse(fields(f))
    await pool().query(`insert into voting.posts (election_id, title, sort, scope, scope_value, scope_class, seats, candidate_sex, candidate_level)
      values ($1,$2,(select coalesce(max(sort), 0) + 1 from voting.posts where election_id = $1),$3,$4,$5,$6,$7,$8)`,
      [id.parse(election), p.title, p.scope, p.scope_value, p.scope_class, p.seats, p.candidate_sex, p.candidate_level])
      .catch((e) => { if (e.code === '23505') throw new UserError('There is already a post with that name.'); throw e })
    await say(actor, 'post.add', election, p.title)
    return { ok: `${p.title} added` }
  })
}
export async function removePost(post: number, _: State, _f: FormData): Promise<State> {
  return run(async () => {
    const actor = await actorFor('admin', 'teacher')
    const p = await one<{ election_id: number; title: string }>('delete from voting.posts where id = $1 returning election_id, title', [id.parse(post)])
    if (p) await say(actor, 'post.remove', p.election_id, p.title)
  })
}
export async function addCandidate(post: number, _: State, f: FormData): Promise<State> {
  return run(async () => {
    const actor = await actorFor('admin', 'teacher'), student = id.parse(f.get('student'))
    const c = await one<{ election_id: number }>(`insert into voting.candidates (election_id, post_id, student_id, statement)
      select election_id, id, $2, $3 from voting.posts where id = $1 returning election_id`, [id.parse(post), student, statement.parse(text(f, 'statement'))])
      .catch((e) => { if (e.code === '23505') throw new UserError('That student is already standing in this election.'); throw e })
    await say(actor, 'candidate.add', c!.election_id, (await one<{ name: string }>('select name from voting.current_students where student_id = $1', [student]))?.name ?? null)
    return { ok: 'Candidate added' }
  })
}
export async function removeCandidate(candidate: number, _: State, _f: FormData): Promise<State> {
  return run(async () => {
    const actor = await actorFor('admin', 'teacher')
    const c = await one<{ election_id: number }>('delete from voting.candidates where id = $1 returning election_id', [id.parse(candidate)])
    if (c) await say(actor, 'candidate.remove', c.election_id)
  })
}

// Running it. The database checks the role and the moment again in each of these.

export async function submitElection(election: number, _: State, _f: FormData): Promise<State> {
  return run(async () => { const a = await actorFor('admin', 'teacher'); await one('select voting.submit_election($1, $2)', [election, a.id]); return { ok: 'Sent for approval' } })
}
export async function approveElection(election: number, _: State, _f: FormData): Promise<State> {
  return run(async () => { const a = await actorFor('admin'); await one('select voting.approve_election($1, $2)', [election, a.id]); return { ok: 'Approved. You can make the codes now.' } })
}
export async function returnElection(election: number, _: State, f: FormData): Promise<State> {
  return run(async () => { const a = await actorFor('admin'); await one('select voting.return_election($1, $2, $3)', [election, a.id, reason.parse(text(f, 'reason'))]); return { ok: 'Sent back for changes' } })
}
export async function extendElection(election: number, _: State, f: FormData): Promise<State> {
  return run(async () => {
    const a = await actorFor('admin')
    await one('select voting.extend_election($1, $2, $3, $4)', [election, a.id, localTime.parse(text(f, 'closes_at')), reason.parse(text(f, 'reason'))])
    return { ok: 'Voting will stay open longer. Codes already handed out still work.' }
  })
}
export async function cancelElection(election: number, _: State, f: FormData): Promise<State> {
  return run(async () => { const a = await actorFor('admin'); await one('select voting.cancel_election($1, $2, $3)', [election, a.id, reason.parse(text(f, 'reason'))]); return { ok: 'Cancelled' } })
}
export async function countElection(election: number, _: State, f: FormData): Promise<State> {
  return run(async () => {
    const a = await actorFor('admin')
    await one('select voting.count_election($1, $2, $3)', [election, a.id, text(f, 'reason') || null])
    redirect(`/results/${election}`)
  })
}

// Codes

export type SlipState = { error?: string; slips?: Slip[]; className?: string; election?: string; school?: string; address?: string; opens?: Date; closes?: Date } | null
/** The only moment a code can be read is in this reply. It is not saved, and loading the page again won't bring it back. */
export async function makeSlips(election: number, classId: number, _: SlipState, f: FormData): Promise<SlipState> {
  return attempt(async () => {
    const actor = await actorFor('admin', 'desk'), one_student = text(f, 'student') ? id.parse(f.get('student')) : null, again = text(f, 'again') === '1'
    const [e, list, classes, place] = await Promise.all([getElection(id.parse(election)), deskList(election, id.parse(classId)), listClasses(election), school()])
    if (!e) throw new UserError('That election no longer exists.')
    const wanted = list.filter((s) => one_student ? s.student_id === one_student : s.state === 'none' || (again && s.state === 'ready'))
    const why = one_student || again ? text(f, 'reason') : null
    const slips = await issueCodes(actor, election, wanted, why || null)
    return { slips, className: classes.find((c) => c.id === classId)?.name, election: e.title, school: place.name, address: siteUrl().replace(/^https?:\/\//, ''), opens: e.opens_at!, closes: e.closes_at! }
  })
}

// Staff accounts

export async function addStaff(_: State, f: FormData): Promise<State> {
  return run(async () => {
    const actor = await actorFor('admin'), input = staffSchema.parse(fields(f))
    const { password } = await staff.createStaff(actor, input)
    return { ok: `Account made for ${input.name}. Give them this starting password. It’s shown once:`, secret: password }
  })
}
export async function resetStaff(user: string, _: State, _f: FormData): Promise<State> {
  return run(async () => ({ ok: 'New starting password, shown once:', secret: await staff.resetPassword(await actorFor('admin'), user) }))
}
export async function changeStaff(user: string, _: State, f: FormData): Promise<State> {
  return run(async () => {
    const actor = await actorFor('admin'), role = text(f, 'role')
    if (role === 'off' || role === 'on') await staff.changeStaff(actor, user, { banned: role === 'off' })
    else if (ROLES.includes(role as Role)) await staff.changeStaff(actor, user, { role: role as Role })
  })
}
