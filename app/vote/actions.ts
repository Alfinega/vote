'use server'
import { cookies } from 'next/headers'
import { redirect, unstable_rethrow } from 'next/navigation'
import { cookieOptions, currentVoter, deviceCookie, network, voterCookie } from '@/lib/auth'
import { bucket, hashToken, newToken, protectCode, readCode } from '@/lib/codes'
import { one, UserError } from '@/lib/db'
import { choicesSchema } from '@/lib/schemas'
import { run, text, type State } from '@/lib/run'

const REFUSED: Record<string, string> = {
  unknown: 'That code isn’t right. Check each letter and number on your slip.',
  used: 'This code has already been used, and each code works only once. If you haven’t voted yet, go to the election desk.',
  cancelled: 'This code was replaced by a newer one. Use your newest slip.',
  early: 'Voting hasn’t opened yet. Keep your slip: the code will work when it does.',
  closed: 'Voting has closed.',
  not_current: 'Your name isn’t on this election’s list. Go to the election desk.',
  paused: 'Too many wrong tries. Wait 5 minutes, or ask at the election desk.',
}

export async function enterCode(_: State, f: FormData): Promise<State> {
  return run(async () => {
    const code = readCode(text(f, 'code'))
    if (!code) throw new UserError('A code is 8 letters and numbers. It never has 0, O, 1, I or L in it.')
    const jar = await cookies()
    let device = jar.get(deviceCookie())?.value
    if (!device) { device = newToken(); jar.set(deviceCookie(), device, cookieOptions(60 * 60 * 24)) }
    const token = newToken()
    const r = await one<{ outcome: string }>('select voting.redeem_code($1, $2, $3, $4) outcome', [protectCode(code), hashToken(token), bucket(device), bucket(await network())])
    if (r?.outcome !== 'ok') throw new UserError(REFUSED[r?.outcome ?? 'unknown'] ?? REFUSED.unknown!)
    jar.set(voterCookie(), token, cookieOptions(60 * 60))
    redirect('/vote/ballot')
  })
}

export type BallotState = { error?: string; review?: boolean; done?: boolean; choices?: Record<string, number[]> } | null
const ENDED: Record<string, string> = {
  expired: 'Your sign-in ended before you voted, so nothing was counted. Go to the election desk for a new code.',
  closed: 'Voting closed before this ballot arrived, so it wasn’t counted.',
  not_current: 'Your name isn’t on this election’s list. Go to the election desk.',
  invalid: 'Something on this ballot doesn’t match your posts. Load the page again and choose once more.',
}

/** Two steps in one form: check, then cast. With scripts on, only the cast reaches the server. */
export async function castBallot(_: BallotState, f: FormData): Promise<BallotState> {
  const choices: Record<string, number[]> = {}
  for (const [key, value] of f) {
    if (!key.startsWith('post:') || typeof value !== 'string' || !value) continue
    ;(choices[key.slice(5)] ??= []).push(Number(value))
  }
  const step = text(f, 'step')
  if (step !== 'cast') return { review: step !== 'edit', choices }
  try {
    const voter = await currentVoter(), ok = choicesSchema.safeParse(choices)
    if (!voter) return { error: ENDED.expired, choices }
    if (!ok.success) return { error: ENDED.invalid, choices }
    const r = await one<{ outcome: string }>('select voting.cast_ballot($1, $2) outcome', [voter.token, JSON.stringify(ok.data)])
    if (r?.outcome === 'counted' || r?.outcome === 'already') {
      if (f.get('js') === '1') return { done: true }
      redirect('/vote/done')
    }
    return { error: ENDED[r?.outcome ?? 'invalid'] ?? ENDED.invalid, choices }
  } catch (e) {
    unstable_rethrow(e)
    console.error('A ballot could not be saved:', (e as { code?: string }).code ?? 'no code') // never the ballot itself
    return { error: 'The vote didn’t reach the school’s records. Your choices are still here. Try again.', review: true, choices }
  }
}
