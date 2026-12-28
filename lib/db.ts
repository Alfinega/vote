import pg from 'pg'
import { env } from './env'

pg.types.setTypeParser(20, Number) // counts and log ids fit easily

const store = globalThis as unknown as { votingPool?: pg.Pool }
export const pool = () => (store.votingPool ??= new pg.Pool({ connectionString: env().DATABASE_URL, max: 8, idleTimeoutMillis: 5000 }))

export async function rows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[]
}
export async function one<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await rows<T>(sql, params))[0]
}

/** A mistake the person can fix. Its message is shown as it stands; any other error is not. */
export class UserError extends Error {}

/** The database speaks to people through errors that start with "SAY:". */
export function asUserError(e: unknown): UserError | null {
  if (e instanceof UserError) return e
  const m = (e as Error)?.message
  return typeof m === 'string' && m.startsWith('SAY:') ? new UserError(m.slice(4)) : null
}
