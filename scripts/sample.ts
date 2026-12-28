import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'
import { migrate } from './migrate'

/** The stand-in for biodata, or the biodata system's own migration files when BIODATA_SQL_DIR names them. */
const biodataSql = () => {
  const dir = process.env.BIODATA_SQL_DIR
  return dir ? readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(join(dir, f), 'utf8')) : [readFileSync(new URL('../tests/biodata.sql', import.meta.url), 'utf8')]
}
// Every name is made up, and every student is surnamed "Sample" so none can pass for a real one.
const FIRST = ['Akello', 'Babirye', 'Chandiru', 'Drani', 'Ekyomu', 'Fiona', 'Gonza', 'Hadijah', 'Isabirye', 'Joan', 'Kato', 'Lunkuse', 'Mirembe', 'Nakato', 'Okello',
  'Patience', 'Quraish', 'Rukundo', 'Sanyu', 'Tendo', 'Uthman', 'Viola', 'Wasswa', 'Zaituni', 'Achen', 'Byaruhanga', 'Candia', 'Dembe', 'Esther', 'Ferdinand']
const HOUSES = ['Red', 'Blue', 'Green', 'Yellow']

/** Builds an empty biodata database, fills it with invented students, and adds voting. */
export async function buildSample(serverUrl: string, database: string, perClass = 30, appPassword?: string) {
  const u = new URL(serverUrl)
  if (!['localhost', '127.0.0.1'].includes(u.hostname)) throw new Error('Practice databases are only made on this computer')
  const admin = new pg.Client({ connectionString: serverUrl })
  await admin.connect()
  await admin.query(`drop database if exists ${admin.escapeIdentifier(database)} with (force)`)
  await admin.query(`create database ${admin.escapeIdentifier(database)}`)
  await admin.end()
  u.pathname = `/${database}`
  const c = new pg.Client({ connectionString: u.toString() })
  await c.connect()
  for (const sql of biodataSql()) await c.query(sql)
  await c.query(`insert into settings values ('current', '{"year": 2026, "term": 3}'), ('school', '{"name": "Practice Secondary School"}')`)
  const classes = (await c.query('select id, level from classes order by level')).rows
  let n = 0
  for (const k of classes) for (let i = 0; i < perClass; i++) {
    n++
    const name = `${FIRST[i % FIRST.length]} ${k.level} Sample${i >= FIRST.length ? ` ${Math.floor(i / FIRST.length) + 1}` : ''}`
    const { rows } = await c.query(`insert into students (name, sex, admission_no, house, health_problem, address) values ($1,$2,$3,$4,'Example note','Example village') returning id`,
      [name, i % 2 ? 'F' : 'M', `SAMPLE-${String(n).padStart(4, '0')}`, HOUSES[i % 4]])
    await c.query('insert into enrolments (student_id, class_id, academic_year) values ($1,$2,2026)', [rows[0].id, k.id])
  }
  await c.end()
  await migrate(u.toString(), appPassword)
  const app = new URL(u)
  app.username = 'voting_app'; app.password = appPassword ?? ''
  return { ownerUrl: u.toString(), appUrl: app.toString() }
}
