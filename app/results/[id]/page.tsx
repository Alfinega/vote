import Image from 'next/image'
import { notFound } from 'next/navigation'
import { int, percent, when } from '@/components/ui'
import { requireActor } from '@/lib/auth'
import { getElection, results, school, turnout, type Result } from '@/lib/elections'

/** Made for the hall projector. While voting runs it shows turnout only, whoever is looking. */
export default async function Screen({ params }: { params: Promise<{ id: string }> }) {
  await requireActor()
  const e = await getElection(int((await params).id) ?? 0)
  if (!e || ['draft', 'submitted', 'cancelled'].includes(e.status)) notFound()
  const counted = e.status === 'counted'
  const [place, t, r] = await Promise.all([school(), turnout(e.id), counted ? results(e.id) : ([] as Result[])])
  const eligible = t.reduce((n, x) => n + x.eligible, 0), voted = t.reduce((n, x) => n + x.voted, 0)
  const posts = [...new Set(r.map((x) => x.post_id))].map((p) => r.filter((x) => x.post_id === p))
  return (
    <main className="screen">
      {!counted && <meta httpEquiv="refresh" content="20" />}
      <header className="row between">
        <div className="row"><Image src="/logo.jpg" alt="" width={72} height={72} style={{ borderRadius: '50%' }} /><div><h1>{e.title}</h1><p className="soft">{place.name}</p></div></div>
        <p className="soft no-print"><a href={`/admin/elections/${e.id}`}>Back to the election</a></p>
      </header>
      <h2>{voted} of {eligible} have voted, {percent(voted, eligible)}</h2>
      {!counted && <p className="soft">{e.phase === 'closed' ? 'Voting has closed. Results appear after the count.' : e.phase === 'waiting' ? `Voting opens ${when(e.opens_at)}.` : `Voting closes ${when(e.closes_at)}. Results appear after the count.`}</p>}
      {counted && e.balanced === false && <p className="note-bad">These totals don’t agree with the number of voters. Don’t announce them.</p>}
      {posts.map((rows) => {
        const p = rows[0]!, tie = rows.some((x) => x.outcome === 'tie'), most = Math.max(1, ...rows.map((x) => x.votes ?? 0))
        return (
          <section key={p.post_id} className="keep">
            <h2>{p.post}</h2>
            {p.shown === 'full' && <p className="soft">{p.ballots} ballots, {p.blanks} left blank{p.seats > 1 && `, ${p.seats} places`}</p>}
            {p.shown === 'winner' && <p className="soft">Few students voted for this post, so the numbers are kept private.</p>}
            {p.shown === 'withheld' ? <p className="soft">Fewer than 5 students voted, so any result would show how someone voted. The returning officer decides what happens next.</p> :
              rows.map((x) => (
                <div key={x.candidate_id} className={`rank ${x.outcome}`}>
                  {x.votes !== null && <span className="fill" style={{ width: `${(100 * x.votes) / most}%` }} />}
                  <span className="face" aria-hidden="true">{x.name.charAt(0)}</span><span><strong>{x.name}</strong> <span className="soft">{x.class_name}</span></span>
                  {x.outcome === 'elected' && <span className="won">Elected</span>}{x.outcome === 'tie' && <span className="won">Tied</span>}
                  {x.votes !== null && <span className="n">{x.votes}</span>}
                </div>
              ))}
            {tie && <p className="soft">There is a tie. The returning officer decides how it’s broken.</p>}
          </section>
        )
      })}
      <h2>Turnout by class</h2>
      {t.map((x) => <div key={x.class_id} className="rank"><span className="fill" style={{ width: percent(x.voted, x.eligible) }} /><span>{x.class_name}</span><span className="n">{x.voted} of {x.eligible}</span></div>)}
    </main>
  )
}
