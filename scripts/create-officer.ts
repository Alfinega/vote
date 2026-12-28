import { pool } from '../lib/db'
import { firstMessage, staffSchema } from '../lib/schemas'
import { createStaff } from '../lib/staff'

// npm run officer:create -- you@example.org "Your Name"
const [email = '', name = ''] = process.argv.slice(2)
const input = staffSchema.safeParse({ email, name, role: 'admin' })
if (!input.success) { console.error(firstMessage(input.error)); process.exit(1) }
const { password } = await createStaff(null, input.data)
console.log(`Returning officer account made. Starting password, shown once: ${password}`)
await pool().end()
