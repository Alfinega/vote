import { notFound } from 'next/navigation'
import * as act from '@/app/admin/actions'
import { ElectionFields } from '@/components/ElectionFields'
import { ActionForm } from '@/components/form'
import { Field, first, int, Meter, percent, Select, when, type Search } from '@/components/ui'
import { requireActor } from '@/lib/auth'
import { findStudents, getElection, listCandidates, listClasses, listHouses, listPosts, PHASES, turnout } from '@/lib/elections'

export default async function ElectionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  const actor = await requireActor(), q = await searchParams, e = await getElection(int((await params).id) ?? 0)
  if (!e) notFound()
  const [classes, posts, candidates, houses, voted] = await Promise.all([listClasses(e.id), listPosts(e.id), listCandidates(e.id), listHouses(), e.status === 'draft' || e.status === 'submitted' ? [] : turnout(e.id)])
  const editing = e.status === 'draft' && actor.role !== 'desk', officer = actor.role === 'admin', live = e.phase === 'waiting' || e.phase === 'open'
  const forPost = int(q.post), words = first(q.find).trim(), found = editing && forPost && words.length > 1 ? await findStudents(forPost, words) : []
  const levels = [...new Set(classes.filter((c) => c.chosen).map((c) => c.level))], bind = <A extends unknown[], R>(f: (n: number, ...a: A) => R, n: number) => f.bind(null, n) as (...a: A) => R
  const total = voted.reduce((n, t) => ({ eligible: n.eligible + t.eligible, voted: n.voted + t.voted }), { eligible: 0, voted: 0 })
  return (
    <>
      <p><a href="/admin">Elections</a></p>
      <div className="row between"><h1>{e.title}</h1><span className={`badge ${e.phase}`}>{PHASES[e.phase]}</span></div>
      <p>Opens {when(e.opens_at)}. Closes {when(e.closes_at)}.{e.description && ` ${e.description}`}</p>
      {e.review_note && e.status === 'draft' && <p className="note">Sent back for changes: {e.review_note}</p>}
      <div className="row">
        {(live || e.phase === 'closed') && actor.role !== 'teacher' && <a className="btn-primary" href={`/admin/elections/${e.id}/codes`}>Voting codes</a>}
        {!['draft', 'submitted', 'cancelled'].includes(e.status) && <a className={e.status === 'counted' ? 'btn-primary' : 'btn-ghost btn-outline'} href={`/results/${e.id}`}>{e.status === 'counted' ? 'Results' : 'Turnout screen'}</a>}
        {e.status === 'counted' && <a className="btn-ghost btn-outline" href={`/admin/elections/${e.id}/export`}>Download as Excel</a>}
      </div>

      {editing && (
        <section className="card pad stack"><details open={!e.opens_at || !classes.some((c) => c.chosen)}><summary>Name, times and classes</summary>
          <ActionForm action={bind(act.saveElection, e.id)} submit="Save"><ElectionFields e={e} classes={classes} /></ActionForm></details></section>
      )}
      {!editing && <p>Classes voting: {classes.filter((c) => c.chosen).map((c) => c.name).join(', ') || 'none chosen'}.</p>}

      {voted.length > 0 && e.status !== 'cancelled' && (
        <section className="card tablewrap"><table>
          <thead><tr><th>Turnout by class</th><th className="num">On the roll</th>{e.status !== 'counted' && <th className="num">Have a code</th>}<th className="num">Voted</th><th className="num">Turnout</th><th /></tr></thead>
          <tbody>{voted.map((t) => <tr key={t.class_id}><td>{t.class_name}</td><td className="num">{t.eligible}</td>{e.status !== 'counted' && <td className="num">{t.coded}</td>}<td className="num">{t.voted}</td><td className="num">{percent(t.voted, t.eligible)}</td><td><Meter done={t.voted} of={t.eligible} /></td></tr>)}
            <tr><td><strong>Everyone</strong></td><td className="num">{total.eligible}</td>{e.status !== 'counted' && <td className="num">{voted.reduce((n, t) => n + (t.coded ?? 0), 0)}</td>}<td className="num"><strong>{total.voted}</strong></td><td className="num">{percent(total.voted, total.eligible)}</td><td /></tr></tbody>
        </table></section>
      )}

      <h2>Posts and candidates</h2>
      {posts.length === 0 && <p className="none">No posts yet. Add one below, such as Head Prefect.</p>}
      {posts.map((p) => (
        <section key={p.id} id={`post-${p.id}`} className="card pad stack">
          <div className="row between">
            <div><h3>{p.title}</h3><p className="soft">{p.group_name}, {p.voters} voters. {p.seats === 1 ? 'One place' : `${p.seats} places`}.{p.candidate_sex && ` ${p.candidate_sex === 'F' ? 'Girls' : 'Boys'} stand.`}{p.candidate_level && ` ${p.candidate_level} stands.`}</p></div>
            {editing && <ActionForm action={bind(act.removePost, p.id)} submit="Remove post" look="btn-danger" className="" confirm={`Remove ${p.title} and its candidates?`} />}
          </div>
          {candidates.filter((c) => c.post_id === p.id).map((c) => (
            <div key={c.id} className="row between">
              <p><strong>{c.name ?? 'No longer a current student'}</strong> <span className="none">{c.class_name}</span>{c.statement && <><br /><span className="soft">{c.statement}</span></>}
                {!c.current && ['draft', 'submitted'].includes(e.status) && <><br /><span className="soft">Biodata no longer lists them as a current student. Remove them before approval.</span></>}</p>
              {editing && <ActionForm action={bind(act.removeCandidate, c.id)} submit="Remove" look="btn-danger" className="" />}
            </div>
          ))}
          {!candidates.some((c) => c.post_id === p.id) && <p className="none">No candidates yet.</p>}
          {editing && (
            <>
              <form action={`/admin/elections/${e.id}#post-${p.id}`} className="row"><input type="hidden" name="post" value={p.id} />
                <label className="field" style={{ flex: '1 1 14rem' }}><span>Add a candidate</span><input className="input" name="find" defaultValue={forPost === p.id ? words : ''} placeholder="Name or admission number" minLength={2} required /></label>
                <button className="btn-ghost btn-outline" style={{ alignSelf: 'flex-end' }}>Search biodata</button></form>
              {forPost === p.id && words && (found.length === 0 ? <p className="note">No current student who may stand for {p.title} matches “{words}”. Check the spelling, their class and status in biodata, or whether they’re already standing.</p> :
                found.map((s) => (
                  <ActionForm key={s.student_id} action={bind(act.addCandidate, p.id)} submit="Add" look="btn-primary small" className="row"><input type="hidden" name="student" value={s.student_id} />
                    <span style={{ flex: '1 1 12rem' }}><strong>{s.name}</strong> <span className="none">{s.class_name}{s.admission_no && `, ${s.admission_no}`}</span></span>
                    <input className="input" style={{ flex: '1 1 12rem', width: 'auto' }} name="statement" maxLength={160} placeholder="One line for the ballot, if any" aria-label={`Line on the ballot for ${s.name}`} /></ActionForm>
                )))}
            </>
          )}
        </section>
      ))}
      {editing && (
        <section className="card pad"><ActionForm action={bind(act.addPost, e.id)} submit="Add post" reset>
          <h3>Add a post</h3>
          <div className="grid2">
            <Field label="Post" name="title" required max={80} />
            <Select label="Who votes for it, and who may stand?" name="group" value="school">
              <option value="school">Everyone in this election</option>
              <optgroup label="One level">{levels.map((l) => <option key={l} value={`level:${l}`}>All of {l}</option>)}</optgroup>
              <optgroup label="One class">{classes.filter((c) => c.chosen).map((c) => <option key={c.id} value={`class:${c.id}`}>{c.name}</option>)}</optgroup>
              {houses.length > 0 && <optgroup label="One house">{houses.map((h) => <option key={h} value={`house:${h}`}>{h} house</option>)}</optgroup>}
            </Select>
            <Field label="Places to fill" name="seats" type="number" min={1} max={10} value={1} hint="Each voter gets this many choices" />
            <Select label="Candidates must be" name="candidate_sex"><option value="">Girls or boys</option><option value="F">Girls</option><option value="M">Boys</option></Select>
            <Select label="Candidates must be in" name="candidate_level"><option value="">Any level that votes for it</option>{levels.map((l) => <option key={l} value={l}>{l}</option>)}</Select>
          </div>
        </ActionForm></section>
      )}

      {editing && <section className="card pad stack"><h2>Ready?</h2><p>After approval, the posts, candidates, classes and opening time are fixed.</p>
        <ActionForm action={bind(act.submitElection, e.id)} submit="Send for approval" /><form action={act.deleteElection.bind(null, e.id)}><button className="btn-danger">Delete this draft</button></form></section>}
      {e.status === 'submitted' && !officer && <p className="note">A returning officer needs to approve this before codes can be made.</p>}
      {e.status === 'submitted' && officer && <section className="card pad stack"><h2>Approve this election?</h2><p>Check the posts, names and times above. Every candidate is checked against biodata again when you approve.</p>
        <ActionForm action={bind(act.approveElection, e.id)} submit="Approve" />
        <ActionForm action={bind(act.returnElection, e.id)} submit="Send back for changes" look="btn-ghost btn-outline"><Field label="What needs changing?" name="reason" required max={200} /></ActionForm></section>}
      {officer && e.status === 'approved' && (
        <section className="card pad stack"><h2>Returning officer</h2>
          {e.phase === 'closed' && <><p>Voting has closed. Counting removes every code and sign-in, and can’t be undone.</p><ActionForm action={bind(act.countElection, e.id)} submit="Count the votes" /></>}
          {live && <details><summary>Keep voting open longer</summary><ActionForm action={bind(act.extendElection, e.id)} submit="Change closing time" look="btn-ghost btn-outline"><div className="grid2"><Field label="New closing time" name="closes_at" type="datetime-local" required /><Field label="Reason" name="reason" required max={200} /></div></ActionForm></details>}
          {e.phase === 'open' && <details><summary>Close now and count</summary><ActionForm action={bind(act.countElection, e.id)} submit="Close and count" look="btn-ghost btn-outline" confirm="Close voting now? Nobody can vote after this."><Field label="Why close early?" name="reason" required max={200} /></ActionForm></details>}
          {e.phase === 'waiting' && <details><summary>Send back for changes</summary><ActionForm action={bind(act.returnElection, e.id)} submit="Send back" look="btn-ghost btn-outline" confirm="Every code already made will stop working. Go on?"><Field label="What needs changing?" name="reason" required max={200} /></ActionForm></details>}
          <details><summary>Cancel this election</summary><ActionForm action={bind(act.cancelElection, e.id)} submit="Cancel the election" look="btn-danger" confirm="Cancel this election? Any votes already cast are thrown away."><Field label="Reason" name="reason" required max={200} /></ActionForm></details>
        </section>
      )}
      {e.status === 'counted' && e.balanced === false && <p className="note-bad">The totals don’t agree with the number of voters. Don’t announce these results. Speak to whoever looks after the system.</p>}
    </>
  )
}
