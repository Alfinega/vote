import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { parse, type HTMLElement } from 'node-html-parser'
import pg from 'pg'
import { readSheet } from 'read-excel-file/node'
import { buildSample } from '../scripts/sample'
import { voteWithScripts } from './scripted-voter'

// Runs a whole election through the real pages, the way a phone with scripts switched off would. Needs `npm run build` first.
const base = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5433/postgres', PORT = 3107, SITE = `http://localhost:${PORT}`
Object.assign(process.env, { CODE_KEY: 'http-test-code-key-http-test-code-key', BETTER_AUTH_SECRET: 'http-test-auth-secret-http-test-auth', SITE_URL: SITE })
const { ownerUrl, appUrl } = await buildSample(base, 'voting_test_http', 30)
process.env.DATABASE_URL = appUrl
const { createStaff } = await import('../lib/staff'), { pool } = await import('../lib/db')
const owner = new pg.Pool({ connectionString: ownerUrl, max: 2 })

let log = ''
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { env: { ...process.env, NODE_ENV: 'production' } })
server.stdout.on('data', (d) => { log += d }); server.stderr.on('data', (d) => { log += d })

class Visitor {
  jar = new Map<string, string>(); path = ''; page!: HTMLElement; status = 0
  async send(path: string, init: RequestInit = {}): Promise<Response> {
    const r = await fetch(SITE + path, { ...init, redirect: 'manual', headers: { ...init.headers, cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '), origin: SITE } })
    for (const c of r.headers.getSetCookie()) { const [k, v] = [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1).split(';')[0]!]; if (/max-age=0/i.test(c) || !v) this.jar.delete(k); else this.jar.set(k, v) }
    return r
  }
  async show(r: Response, path: string): Promise<this> {
    const to = r.headers.get('location')
    if (r.status >= 300 && r.status < 400 && to) return this.go(to.replace(SITE, ''))
    this.path = path; this.status = r.status; this.page = parse(await r.text())
    return this
  }
  async go(path: string) { return this.show(await this.send(path), path.split('#')[0]!) }
  get text() { return this.page.querySelector('body')!.structuredText.replace(/\s+/g, ' ') }
  forms(button: string) { return this.page.querySelectorAll('form').filter((f) => f.querySelectorAll('button').some((b) => b.text.trim().startsWith(button))) }
  async press(button: string, values: Record<string, string | string[]> = {}, form = this.forms(button)[0]) {
    assert.ok(form, `no form with "${button}" on ${this.path}`)
    const data = new FormData()
    for (const i of form.querySelectorAll('input,textarea,select')) {
      const name = i.getAttribute('name'), type = i.getAttribute('type')
      if (!name || name in values || i.hasAttribute('disabled')) continue
      if (type === 'checkbox' || type === 'radio') { if (i.hasAttribute('checked')) data.append(name, i.getAttribute('value') ?? 'on') }
      else if (i.tagName === 'SELECT') data.append(name, (i.querySelector('option[selected]') ?? i.querySelector('option'))?.getAttribute('value') ?? '')
      else data.append(name, i.getAttribute('value') ?? '')
    }
    const b = form.querySelectorAll('button').find((x) => x.text.trim().startsWith(button))!
    if (b.getAttribute('name')) data.append(b.getAttribute('name')!, b.getAttribute('value') ?? '')
    for (const [k, v] of Object.entries(values)) for (const x of [v].flat()) data.append(k, x)
    return this.show(await this.send(this.path, { method: 'POST', body: data }), this.path)
  }
}
const passed: string[] = []
const check = async (name: string, work: () => Promise<void> | void) => { await work(); passed.push(name); console.log(`ok  ${name}`) }
const has = (v: Visitor, re: RegExp) => assert.match(v.text, re, `on ${v.path}`)
const local = (ms: number) => new Date(Date.now() + ms + 3 * 3600e3).toISOString().slice(0, 16)

try {
  for (let i = 0; ; i++) { try { await fetch(SITE + '/vote'); break } catch { if (i > 60) throw new Error(`The site didn’t start:\n${log}`); await new Promise((r) => setTimeout(r, 250)) } }
  const first = await createStaff(null, { name: 'Test Officer', email: 'officer@example.test', role: 'admin' })
  const officer = new Visitor(), teacher = new Visitor(), desk = new Visitor(), nobody = new Visitor()
  const enter = async (v: Visitor, email: string, start: string) => {
    await v.go('/admin/login'); await v.press('Sign in', { email, password: start })
    has(v, /Choose your own password/)
    await v.go('/admin'); has(v, /Choose your own password/)
    await v.press('Change password', { current: start, next: 'four invented test words', again: 'four invented test words' })
  }

  await check('staff pages send a stranger to sign in, and give nothing away', async () => {
    for (const p of ['/admin', '/admin/students', '/admin/staff', '/admin/activity', '/results/1', '/admin/elections/1', '/admin/elections/1/codes']) { await nobody.go(p); assert.equal(nobody.path, '/admin/login', p) }
    assert.equal((await nobody.send('/admin/elections/1/export')).status, 404)
    for (const p of ['/api/students', '/api/elections/1/results', '/api/setup', '/api/vote']) assert.equal((await nobody.send(p)).status, 404, p)
  })
  await check('the first officer must replace the starting password, then adds two staff', async () => {
    await enter(officer, 'officer@example.test', first.password); has(officer, /Elections.*120/)
    for (const [name, email, role, v] of [['Test Teacher', 'teacher@example.test', 'teacher', teacher], ['Test Desk', 'desk@example.test', 'desk', desk]] as const) {
      await officer.go('/admin/staff'); await officer.press('Make account', { name, email, role })
      await enter(v, email, officer.page.querySelector('.secret')!.text); has(v, /Elections/)
    }
  })
  await check('wrong passwords are paused after 8 tries', async () => {
    const v = new Visitor()
    for (let i = 0; i < 9; i++) { await v.go('/admin/login'); await v.press('Sign in', { email: 'someone@example.test', password: 'wrong wrong wrong' }) }
    has(v, /Too many wrong passwords/)
  })

  let election = 0
  await check('a teacher sets up an election, with candidates found only in biodata', async () => {
    await teacher.go('/admin/elections/new')
    await teacher.press('Save and add posts', { title: 'Prefects 2026', opens_at: local(-60e3), closes_at: local(2 * 3600e3) })
    election = Number(teacher.path.split('/').at(-1))
    const classes = Object.fromEntries((await owner.query('select level, id from classes')).rows.map((r) => [r.level, r.id]))
    for (const p of [{ title: 'Head Prefect', group: 'school' }, { title: 'Head Girl', group: 'school', candidate_sex: 'F' }, { title: 'S1 Class Prefect', group: `class:${classes.S1}` },
      { title: 'Red House Captain', group: 'house:Red' }, { title: 'S2 Councillors', group: 'level:S2', seats: '2' }] as Record<string, string>[]) { await teacher.press('Add post', p); has(teacher, new RegExp(p.title!)) }
    const post = (await owner.query('select title, id from voting.posts')).rows.reduce((o, r) => ({ ...o, [r.title]: r.id }), {} as Record<string, number>)
    const add = async (title: string, name: string) => {
      await teacher.go(`/admin/elections/${election}?post=${post[title]}&find=${encodeURIComponent(name)}`)
      const form = teacher.forms('Add').find((f) => f.structuredText.includes(name)); assert.ok(form, `${name} not offered for ${title}`)
      await teacher.press('Add', {}, form); has(teacher, new RegExp(name))
    }
    for (const n of ['Akello S4', 'Babirye S4', 'Chandiru S4']) await add('Head Prefect', n)
    await teacher.go(`/admin/elections/${election}?post=${post['Head Girl']}&find=Ekyomu+S4`); has(teacher, /No current student who may stand/)
    await teacher.go(`/admin/elections/${election}?post=${post['Head Girl']}&find=Somebody+Else`); has(teacher, /No current student who may stand/)
    for (const n of ['Drani S4', 'Fiona S4']) await add('Head Girl', n)
    for (const n of ['Gonza S1', 'Hadijah S1']) await add('S1 Class Prefect', n)
    for (const n of ['Isabirye S3', 'Mirembe S3']) await add('Red House Captain', n)
    for (const n of ['Joan S2', 'Kato S2', 'Lunkuse S2']) await add('S2 Councillors', n)
    await teacher.press('Send for approval'); has(teacher, /returning officer needs to approve/)
    assert.equal(teacher.forms('Approve').length, 0)
  })
  await check('only the officer approves; a teacher can’t open the codes; the desk can', async () => {
    await officer.go(`/admin/elections/${election}`); await officer.press('Approve'); has(officer, /Voting is open/)
    await teacher.go(`/admin/elections/${election}/codes`); assert.equal(teacher.status, 404)
    await teacher.go('/admin/staff'); assert.equal(teacher.status, 404)
    await desk.go(`/admin/elections/${election}/codes`); assert.equal(desk.status, 200)
  })

  type Slip = { name: string; cls: string; code: string }
  const slips: Slip[] = []
  await check('the desk prints a sheet for each class: 120 different codes, shown once', async () => {
    const classes = (await owner.query('select id, level from classes order by level')).rows
    for (const c of classes) {
      await desk.go(`/admin/elections/${election}/codes?class=${c.id}`); await desk.press('Make codes')
      const made = desk.page.querySelectorAll('.slip').map((s) => ({ name: s.querySelector('.who')!.text, cls: c.level, code: s.querySelector('.slipcode')!.text }))
      assert.equal(made.length, 30); slips.push(...made)
      await desk.go(`/admin/elections/${election}/codes?class=${c.id}`); assert.equal(desk.page.querySelectorAll('.slip').length, 0)
    }
    assert.equal(new Set(slips.map((s) => s.code)).size, 120)
    for (const s of slips) assert.match(s.code, /^[A-HJKMNP-Z2-9]{4} [A-HJKMNP-Z2-9]{4}$/)
  })

  const open = async (code: string) => { const v = new Visitor(); await v.go('/vote'); await v.press('Open my ballot', { code }); return v }
  const expected = new Map<string, number>(), blanks = new Map<string, number>()
  const vote = async (v: Visitor, seed: number) => {
    const picks: Record<string, string[]> = {}, seen: [string, string[]][] = []
    v.page.querySelectorAll('fieldset').forEach((f, i) => {
      const options = f.querySelectorAll('.choice').filter((l) => l.querySelector('input')!.getAttribute('value')), post = f.querySelector('legend')!.text
      const sorted = options.sort((a, b) => a.querySelector('strong')!.text.localeCompare(b.querySelector('strong')!.text))
      const want = (seed + i) % 9 === 0 ? [] : options[0]!.querySelector('input')!.getAttribute('type') === 'checkbox' ? sorted.filter((_, n) => n !== seed % 3) : [sorted[(seed * 7 + i) % 5 % sorted.length]!]
      if (want.length) picks[want[0]!.querySelector('input')!.getAttribute('name')!] = want.map((l) => l.querySelector('input')!.getAttribute('value')!)
      seen.push([post, want.map((l) => l.querySelector('strong')!.text)])
    })
    const all = Object.fromEntries(v.page.querySelectorAll('fieldset input').map((i) => [i.getAttribute('name')!, [] as string[]]))
    await v.press('Check my choices', { ...all, ...picks }); has(v, /Check your choices/)
    for (const [, names] of seen) for (const n of names) has(v, new RegExp(n))
    await v.press('Cast my vote'); assert.equal(v.path, '/vote/done')
    for (const [post, names] of seen) { if (!names.length) blanks.set(post, (blanks.get(post) ?? 0) + 1); for (const n of names) expected.set(`${post}: ${n}`, (expected.get(`${post}: ${n}`) ?? 0) + 1) }
  }

  await check('a code opens the right ballot once, and never again', async () => {
    const me = slips[0]!, v = await open(me.code.toLowerCase().replace(' ', '-'))
    assert.equal(v.path, '/vote/ballot'); has(v, new RegExp(`Voting as ${me.name}`))
    assert.deepEqual(v.page.querySelectorAll('legend').map((l) => l.text), ['Head Prefect', 'Head Girl', 'S1 Class Prefect', 'Red House Captain'])
    const second = await open(me.code); assert.equal(second.path, '/vote'); has(second, /already been used/)
    await v.go('/vote'); has(v, /hasn’t finished voting/); await v.go('/vote/ballot'); has(v, /Voting as/)
    await vote(v, 0)
    await v.go('/vote/ballot'); has(v, /Your vote is counted/)
    has(await open(me.code), /already been used/)
  })
  await check('wrong and malformed codes are refused in plain words', async () => {
    has(await open('AAAA 2222'), /That code isn’t right/); has(await open('ABCD 0OIL'), /never has 0, O, 1, I or L/)
  })
  await check('a dropped phone gets a new code, the old one dies, and a voter can’t get another', async () => {
    const me = slips[1]!, old = await open(me.code), cls = (await owner.query(`select id from classes where level = 'S1'`)).rows[0].id
    const student = String((await owner.query('select id from students where name = $1', [me.name])).rows[0].id), voter = String((await owner.query('select id from students where name = $1', [slips[0]!.name])).rows[0].id)
    await desk.go(`/admin/elections/${election}/codes?class=${cls}`); has(desk, /Signed in, not voted/)
    const form = desk.forms('Replace unused codes')[0]!
    await desk.press('Replace unused codes', { again: '0', student, reason: '' }, form); has(desk, /why the old code/)
    await desk.press('Replace unused codes', { again: '0', student, reason: 'Phone went off' }, desk.forms('Replace unused codes')[0]!)
    const fresh = desk.page.querySelectorAll('.slipcode').map((s) => s.text); assert.equal(fresh.length, 1)
    await desk.press('Replace unused codes', { again: '0', student: voter, reason: 'Asked nicely' }, desk.forms('Replace unused codes')[0]!); has(desk, /has already voted/)
    await old.go('/vote/ballot'); has(old, /Enter your code first/)
    has(await open(me.code), /replaced by a newer one/)
    await vote(await open(fresh[0]!), 1); slips[1]!.code = fresh[0]!
  })
  await check('with scripts on, losing the network at the cast keeps the choices, and the retry counts once', async () => {
    const mine = slips.find((s) => s.cls === 'S2')!
    for (const [post, names] of await voteWithScripts(SITE, mine.code)) for (const n of names) expected.set(`${post}: ${n}`, (expected.get(`${post}: ${n}`) ?? 0) + 1)
    slips.splice(slips.indexOf(mine), 1); slips.push(mine)
  })
  await check('102 more students vote, 15 at a time', async () => {
    const queue = slips.slice(2, 104)
    for (let i = 0; i < queue.length; i += 15) await Promise.all(queue.slice(i, i + 15).map(async (s, n) => vote(await open(s.code), i + n + 2)))
    assert.equal((await owner.query('select count(*)::int n from voting.participation')).rows[0].n, 105)
  })
  await check('while voting is open, no screen or file shows a result', async () => {
    await officer.go(`/results/${election}`); has(officer, /105 of 120 have voted, 88%/); has(officer, /Results appear after the count/)
    assert.ok(!/Akello|Elected/.test(officer.text))
    assert.equal((await officer.send(`/admin/elections/${election}/export`)).status, 404)
    await desk.go(`/admin/elections/${election}`); assert.equal(desk.forms('Close and count').length, 0)
  })
  await check('the officer closes early with a reason, and every total matches what was chosen', async () => {
    await officer.go(`/admin/elections/${election}`); await officer.press('Close and count', { reason: 'Everyone in school has voted' }, officer.forms('Close and count')[0])
    assert.equal(officer.path, `/results/${election}`)
    const { results } = await import('../lib/elections'), r = await results(election)
    for (const x of r) { assert.equal(x.shown, 'full', x.post); assert.equal(x.votes, expected.get(`${x.post}: ${x.name}`) ?? 0, `${x.post}: ${x.name}`); assert.equal(x.blanks, blanks.get(x.post) ?? 0, `${x.post} blanks`) }
    for (const x of r) has(officer, new RegExp(`${x.name}.{0,40}${x.votes}`))
    assert.equal((await owner.query('select balanced from voting.elections')).rows[0].balanced, true)
  })
  await check('the Excel file holds the same totals', async () => {
    const file = Buffer.from(await (await teacher.send(`/admin/elections/${election}/export`)).arrayBuffer())
    const sheet = await readSheet(file, 'Results'), rows = sheet.slice(sheet.findIndex((x) => x[0] === 'Post') + 1)
    assert.equal(rows.length, 12)
    for (const x of rows) assert.equal(x[3], expected.get(`${x[0]}: ${x[1]}`) ?? 0)
    const turnout = await readSheet(file, 'Turnout'); assert.deepEqual(turnout.at(-1)!.slice(0, 3), ['Everyone', 120, 105])
  })
  await check('after the count, unused codes are dead', async () => has(await open(slips[110]!.code), /That code isn’t right/))
  await check('no code, choice or student name reached the server log or the activity log', async () => {
    const audit = JSON.stringify((await owner.query('select * from voting.audit_log')).rows)
    for (const s of slips) for (const c of [s.code, s.code.replace(' ', '')]) { assert.ok(!log.includes(c)); assert.ok(!audit.includes(c)) }
    assert.ok(!/post:|candidate_id|Sample/.test(log), log); assert.ok(!/Error|failed/i.test(log), log)
    await officer.go('/admin/activity'); has(officer, /Replaced a code.*Phone went off/)
  })
  await check('every page refuses framing and outside scripts', async () => {
    const h = (await nobody.send('/vote')).headers
    assert.match(h.get('content-security-policy') ?? '', /script-src 'self' 'nonce-.*frame-ancestors 'none'/); assert.equal(h.get('cache-control'), 'no-store')
  })
  console.log(`\n${passed.length} checks passed`)
} catch (e) {
  console.error(e); console.error(log.slice(-1500)); process.exitCode = 1
} finally {
  server.kill(); await pool().end(); await owner.end()
}
