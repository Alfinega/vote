import assert from 'node:assert/strict'
import { CookieJar, JSDOM, VirtualConsole } from 'jsdom'

/** One student votes with the page's own scripts running, and loses the network at the worst moment.
 *  This is a simulated page, not a real browser: it checks behaviour, not looks. Returns what was chosen. */
export async function voteWithScripts(site: string, code: string): Promise<[string, string[]][]> {
  const jar = new CookieJar(), faults: string[] = []
  let offline = false, posts = 0
  const load = async (path: string) => {
    const con = new VirtualConsole()
    con.on('jsdomError', (e) => { if (!/navigation/i.test(e.message)) faults.push(e.message) }) // jsdom can't follow links by itself
    const dom = await JSDOM.fromURL(site + path, { runScripts: 'dangerously', resources: 'usable', cookieJar: jar, pretendToBeVisual: true, virtualConsole: con, beforeParse(w) {
      const send = async (input: string | URL, init: RequestInit = {}) => {
        const url = new URL(String(input), w.location.href)
        if (offline) throw new TypeError('Failed to fetch')
        let body = init.body as BodyInit | undefined
        if (body && (body as object).constructor.name === 'FormData') { const f = new FormData(); for (const [k, v] of body as unknown as Iterable<[string, string]>) f.append(k, v); body = f }
        if (init.method === 'POST') posts++
        const headers = new Headers(init.headers); headers.set('cookie', await jar.getCookieString(url.href)); headers.set('origin', site)
        const r = await fetch(url, { method: init.method, headers, body, redirect: init.redirect })
        for (const c of r.headers.getSetCookie()) await jar.setCookie(c, url.href)
        return r
      }
      Object.assign(w, { fetch: send, Headers, Response, Request, ReadableStream, WritableStream, TransformStream, TextEncoder, TextDecoder, AbortController, structuredClone, scrollTo() {} })
      w.Element.prototype.scrollIntoView = () => {}
    } })
    await new Promise((r) => setTimeout(r, 1200))
    return dom.window.document
  }
  const until = async (what: string, ready: () => unknown) => { for (let i = 0; i < 100; i++) { if (ready()) return; await new Promise((r) => setTimeout(r, 50)) } throw new Error(`Timed out: ${what}. ${faults.join(' ')}`) }
  const button = (d: Document, label: string) => [...d.querySelectorAll('button')].find((b) => b.textContent!.startsWith(label))

  let d = await load('/vote')
  d.querySelector<HTMLInputElement>('input[name=code]')!.value = code; button(d, 'Open my ballot')!.click()
  await until('the ballot opens', () => d.querySelector('fieldset') || d.defaultView!.location.pathname === '/vote/ballot')
  d = await load('/vote/ballot'); posts = 0
  const chosen: [string, string[]][] = [...d.querySelectorAll('fieldset')].map((f) => {
    const all = [...f.querySelectorAll<HTMLInputElement>('input')].filter((i) => i.value), take = all[0]!.type === 'checkbox' ? all.slice(0, 2) : all.slice(0, 1)
    take.forEach((i) => i.click())
    return [f.querySelector('legend')!.textContent!, take.map((i) => i.closest('label')!.querySelector('strong')!.textContent!)]
  })
  button(d, 'Check my choices')!.click(); await until('the check step', () => button(d, 'Cast my vote'))
  assert.equal(posts, 0, 'checking sends nothing')
  button(d, 'Change something')!.click(); await until('back to the ballot', () => button(d, 'Check my choices'))
  assert.equal(d.querySelectorAll('fieldset input:checked').length, chosen.flatMap((c) => c[1]).length, 'choices are kept')
  button(d, 'Check my choices')!.click(); await until('the check step again', () => button(d, 'Cast my vote'))
  offline = true; button(d, 'Cast my vote')!.click()
  await until('the no-connection message', () => /No connection/.test(d.body.textContent!) && button(d, 'Cast my vote')?.disabled === false)
  assert.equal(d.querySelectorAll('.check').length, chosen.length, 'choices are still on the page')
  offline = false; button(d, 'Cast my vote')!.click(); await until('the vote is sent', () => posts === 1)
  await new Promise((r) => setTimeout(r, 500))
  assert.match((await load('/vote/ballot')).body.textContent!, /Your vote is counted/)
  assert.deepEqual(faults, [])
  return chosen
}
