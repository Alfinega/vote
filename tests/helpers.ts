import { after } from 'node:test'
import pg from 'pg'
import { buildSample } from '../scripts/sample'

const base = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5433/postgres'
Object.assign(process.env, { CODE_KEY: 'test-code-key-test-code-key-test-code-key', BETTER_AUTH_SECRET: 'test-auth-secret-test-auth-secret-test' })

/** A throwaway database. `owner` can look at everything; the code under test signs in as voting_app, like the real app. */
export async function setUp(name: string, perClass = 12) {
  const { ownerUrl, appUrl } = await buildSample(base, name, perClass)
  process.env.DATABASE_URL = appUrl
  const owner = new pg.Pool({ connectionString: ownerUrl, max: 4 })
  const { pool } = await import('../lib/db')
  after(async () => {
    await pool().end(); await owner.end()
    const c = new pg.Client({ connectionString: base }); await c.connect()
    await c.query(`drop database if exists ${name} with (force)`); await c.end()
  })
  for (const [id, role] of [['ro', 'admin'], ['teacher', 'teacher'], ['desk', 'desk']])
    await owner.query(`insert into voting."user" (id, name, email, "emailVerified", role) values ($1,$1,$1 || '@example.test',false,$2)`, [id, role])
  return { owner, app: pool() }
}
export const actor = (id: 'ro' | 'teacher' | 'desk') => ({ id, name: id, email: `${id}@example.test`, role: id === 'ro' ? 'admin' as const : id, mustChangePassword: false })

type Q = Pick<pg.Pool, 'query'>
export const val = async (db: Q, sql: string, p: unknown[] = []) => Object.values((await db.query(sql, p)).rows[0] ?? {})[0] as never
export const students = async (owner: Q, level: string, sex?: string) =>
  (await owner.query('select student_id, name, admission_no, class_id, house from voting.current_students where level = $1 and ($2::text is null or sex = $2) order by student_id', [level, sex ?? null])).rows as { student_id: number; name: string; admission_no: string; class_id: number; house: string }[]

/** Head Girl for everyone (girls stand), a prefect for S1, and a captain for Red house. */
export async function makeElection(app: Q, owner: Q, over: { opens?: string; closes?: string; levels?: string[]; hideBelow?: number } = {}) {
  const levels = over.levels ?? ['S1', 'S2']
  const election = await val(app, `insert into voting.elections (title, created_by, opens_at, closes_at, hide_below) values ('Prefects 2026', 'teacher', now() + $1::interval, now() + $2::interval, $3) returning id`,
    [over.opens ?? '-1 minute', over.closes ?? '2 hours', over.hideBelow ?? 10]) as number
  await app.query('insert into voting.election_classes select $1, id from voting.school_classes where level = any($2)', [election, levels])
  const post = async (title: string, sort: number, scope: string, value: string | null, cls: number | null, sex: string | null) =>
    await val(app, 'insert into voting.posts (election_id, title, sort, scope, scope_value, scope_class, candidate_sex) values ($1,$2,$3,$4,$5,$6,$7) returning id', [election, title, sort, scope, value, cls, sex]) as number
  const girls = await students(owner, levels[0]!, 'F'), boys = await students(owner, levels[0]!, 'M')
  const headGirl = await post('Head Girl', 1, 'school', null, null, 'F')
  const prefect = await post('S1 Prefect', 2, 'class', null, girls[0]!.class_id, null)
  const captain = await post('Red Captain', 3, 'house', 'red', null, null)
  const stand = async (p: number, s: number) => await val(app, 'insert into voting.candidates (election_id, post_id, student_id) values ($1,$2,$3) returning id', [election, p, s]) as number
  const red = boys.filter((b) => b.house === 'Red'), rest = boys.filter((b) => b.house !== 'Red')
  const k = {
    girls: [await stand(headGirl, girls[0]!.student_id), await stand(headGirl, girls[1]!.student_id)],
    prefects: [await stand(prefect, girls[2]!.student_id), await stand(prefect, rest[0]!.student_id)],
    captains: [await stand(captain, red[0]!.student_id), await stand(captain, red[1]!.student_id)],
  }
  return { election, headGirl, prefect, captain, k }
}
export async function approve(app: Q, election: number) {
  await app.query('select voting.submit_election($1, $2)', [election, 'teacher'])
  await app.query('select voting.approve_election($1, $2)', [election, 'ro'])
}
