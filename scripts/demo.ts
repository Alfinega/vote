import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { buildSample } from './sample'

// npm run demo: a practice copy with invented students, on this computer only.
const server = process.env.PRACTICE_SERVER ?? 'postgres://postgres:postgres@localhost:5432/postgres'
const database = 'voting_practice', password = randomBytes(24).toString('base64url')
const secrets = { BETTER_AUTH_SECRET: randomBytes(36).toString('base64url'), CODE_KEY: randomBytes(36).toString('base64url') }
const file = process.env.PRACTICE_ENV_FILE ?? '.env.local'
if (existsSync(file) && !process.argv.includes('--replace')) {
  console.error(`${file} is already here. To throw it and the old practice copy away and start again, run: npm run demo -- --replace`)
  process.exit(1)
}
const { appUrl } = await buildSample(server, database, 30, password)
Object.assign(process.env, secrets, { DATABASE_URL: appUrl })
writeFileSync(file, `# Practice copy, made by npm run demo\nDATABASE_URL=${appUrl}\nBETTER_AUTH_SECRET=${secrets.BETTER_AUTH_SECRET}\nCODE_KEY=${secrets.CODE_KEY}\nSITE_URL=http://localhost:3000\n`, { mode: 0o600 })

const { pool } = await import('../lib/db'), { createStaff } = await import('../lib/staff')
console.log('\nPractice copy ready: 120 invented students in S1 to S4.\n\nStarting passwords, shown once:')
for (const [name, email, role] of [['Practice Officer', 'officer@example.test', 'admin'], ['Practice Teacher', 'teacher@example.test', 'teacher'], ['Practice Desk', 'desk@example.test', 'desk']] as const) {
  const { password } = await createStaff(null, { name, email, role })
  console.log(`  ${email.padEnd(22)} ${password}   ${name}`)
}
console.log('\nNow run: npm run build && npm start, and open http://localhost:3000/admin\n')
await pool().end()
