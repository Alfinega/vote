import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto'
import { env } from './env'

// 31 characters: no 0 or O, no 1, I or L.
export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 8

/** Eight characters from the system's secure random source, always mixing letters and digits. */
export function makeCode(): string {
  for (;;) {
    const code = Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
    if (/[A-Z]/.test(code) && /\d/.test(code)) return code
  }
}

/** Forgives small letters, spaces and dashes. Returns null for anything that can't be a code. */
export function readCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[\s\-–—.]/g, '')
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : null
}
export const showCode = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`

/** What the database keeps. Without CODE_KEY, which is not in the database, it can't be turned back into a code. */
export const protectCode = (code: string) => createHmac('sha256', env().CODE_KEY).update(`code:${code}`).digest()

export const newToken = () => randomBytes(32).toString('base64url')
export const hashToken = (token: string) => createHash('sha256').update(token).digest()
/** Devices and networks are counted under a keyed hash, so no address is stored. */
export const bucket = (value: string) => createHmac('sha256', env().CODE_KEY).update(`bucket:${value}`).digest('base64url').slice(0, 22)
