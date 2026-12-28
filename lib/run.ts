import { revalidatePath } from 'next/cache'
import { unstable_rethrow } from 'next/navigation'
import { z } from 'zod'
import { asUserError } from './db'
import { firstMessage } from './schemas'

export type State = { ok?: string; error?: string; secret?: string } | null

/** Shows mistakes people can fix in plain words. Anything else goes to the server log, without the values involved. */
export async function attempt<T>(work: () => Promise<T>): Promise<T | { error: string }> {
  try {
    const result = await work()
    revalidatePath('/', 'layout')
    return result
  } catch (e) {
    unstable_rethrow(e)
    const known = asUserError(e)
    if (known) return { error: known.message }
    if (e instanceof z.ZodError) return { error: firstMessage(e) }
    console.error('Action failed:', (e as { code?: string }).code ?? '', (e as Error).message)
    return { error: 'That didn’t work and nothing was saved. Try again in a moment.' }
  }
}
export const run = async (work: () => Promise<State | void>): Promise<State> => (await attempt(work)) ?? { ok: 'Saved' }
export const text = (f: FormData, key: string) => String(f.get(key) ?? '')
export const fields = (f: FormData) => Object.fromEntries([...f].filter(([, v]) => typeof v === 'string'))
