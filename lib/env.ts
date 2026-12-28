import { z } from 'zod'

const schema = z.object({
  DATABASE_URL: z.string().startsWith('postgres', 'DATABASE_URL must be the biodata database, signed in as voting_app'),
  BETTER_AUTH_SECRET: z.string().min(32),
  CODE_KEY: z.string().min(32, 'CODE_KEY must be at least 32 characters. Voting codes can’t be checked without it.'),
  SITE_URL: z.url().optional(),
})
let parsed: z.infer<typeof schema> | undefined
export const env = () => (parsed ??= schema.parse(process.env))

export function siteUrl() {
  if (env().SITE_URL) return env().SITE_URL!.replace(/\/$/, '')
  const host = process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL
  return host ? `https://${host}` : 'http://localhost:3000'
}
