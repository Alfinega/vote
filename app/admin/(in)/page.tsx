import { when } from '@/components/ui'
import { requireActor } from '@/lib/auth'
import { one } from '@/lib/db'
import { listElections, PHASES, school } from '@/lib/elections'

export default async function Elections() {
  const actor = await requireActor()
  const [list, place, n] = await Promise.all([listElections(), school(), one<{ students: number; classes: number }>('select count(*) students, count(distinct class_id) classes from voting.current_students')])
  return (
    <>
      <div className="row between"><h1>Elections</h1>{actor.role !== 'desk' && <a className="btn-primary" href="/admin/elections/new">New election</a>}</div>
      <dl className="stats card pad">
        <div><dt>Current students in biodata</dt><dd>{n!.students}</dd></div><div><dt>Classes with students</dt><dd>{n!.classes}</dd></div><div><dt>School year</dt><dd>{place.year}</dd></div>
      </dl>
      {n!.students === 0 && <p className="note">Biodata has no active students placed in a class for {place.year}. Voters and candidates come from there, so add them in biodata first.</p>}
      {list.length === 0 ? <div className="card pad"><h2>No elections yet</h2><p>Start with its name, its times and the classes that vote. You add posts and candidates next.</p></div> : (
        <div className="card tablewrap"><table>
          <thead><tr><th>Election</th><th>State</th><th>Opens</th><th>Closes</th></tr></thead>
          <tbody>{list.map((e) => <tr key={e.id}><td><a href={`/admin/elections/${e.id}`}><strong>{e.title}</strong></a></td><td><span className={`badge ${e.phase}`}>{PHASES[e.phase]}</span></td><td>{when(e.opens_at)}</td><td>{when(e.closes_at)}</td></tr>)}</tbody>
        </table></div>
      )}
    </>
  )
}
