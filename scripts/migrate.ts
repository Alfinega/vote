import { readdirSync, readFileSync } from 'node:fs'
import pg from 'pg'

const dir = new URL('../db/', import.meta.url)

/** Runs as the database owner. Records what it ran in voting.schema_migrations, apart from biodata's own list. */
export async function migrate(ownerUrl: string, appPassword?: string) {
  const c = new pg.Client({ connectionString: ownerUrl })
  await c.connect()
  try {
    await c.query('select pg_advisory_lock(7202612)')
    const has = (await c.query(`select to_regclass('voting.schema_migrations') t`)).rows[0].t
    const done = new Set(has ? (await c.query('select name from voting.schema_migrations')).rows.map((r) => r.name as string) : [])
    const applied: string[] = []
    for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue
      await c.query('begin')
      try {
        await c.query(readFileSync(new URL(name, dir), 'utf8'))
        await c.query('create table if not exists voting.schema_migrations (name text primary key, applied_at timestamptz not null default now())')
        await c.query('insert into voting.schema_migrations (name) values ($1)', [name])
        await c.query('commit')
      } catch (e) {
        await c.query('rollback')
        throw new Error(`${name} failed and was rolled back: ${(e as Error).message}`)
      }
      applied.push(name)
    }
    if (appPassword) await c.query(`alter role voting_app password ${c.escapeLiteral(appPassword)}`)
    return applied
  } finally { await c.end() }
}

if (process.argv[1]?.endsWith('migrate.ts')) {
  const url = process.env.OWNER_DATABASE_URL
  if (!url) { console.error('Set OWNER_DATABASE_URL to the biodata database, signed in as its owner.'); process.exit(1) }
  const applied = await migrate(url, process.env.VOTING_APP_PASSWORD)
  console.log(applied.length ? `Applied ${applied.join(', ')}` : 'The voting tables are up to date')
}
