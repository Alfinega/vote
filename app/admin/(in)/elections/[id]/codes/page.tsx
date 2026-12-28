import { notFound } from 'next/navigation'
import { makeSlips } from '@/app/admin/actions'
import { int, when, type Search } from '@/components/ui'
import { requireActor } from '@/lib/auth'
import { deskList, getElection, turnout } from '@/lib/elections'
import { Desk } from './Desk'

export default async function Codes({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  await requireActor('admin', 'desk')
  const e = await getElection(int((await params).id) ?? 0), chosen = int((await searchParams).class)
  if (!e || e.status !== 'approved') notFound()
  const classes = await turnout(e.id), cls = classes.find((c) => c.class_id === chosen)
  return (
    <>
      <p className="no-print"><a href={`/admin/elections/${e.id}`}>{e.title}</a></p>
      <div className="no-print"><h1>Voting codes</h1><p>Voting opens {when(e.opens_at)} and closes {when(e.closes_at)}. Codes stop working then.</p></div>
      <div className="card tablewrap no-print"><table>
        <thead><tr><th>Class</th><th className="num">On the roll</th><th className="num">Have a code</th><th className="num">Voted</th></tr></thead>
        <tbody>{classes.map((c) => <tr key={c.class_id}><td><a href={`?class=${c.class_id}`} aria-current={c.class_id === chosen ? 'true' : undefined}><strong>{c.class_name}</strong></a></td><td className="num">{c.eligible}</td><td className="num">{c.coded}</td><td className="num">{c.voted}</td></tr>)}</tbody>
      </table></div>
      {cls ? <Desk key={cls.class_id} className={cls.class_name} open={e.phase !== 'closed'} list={await deskList(e.id, cls.class_id)} action={makeSlips.bind(null, e.id, cls.class_id)} /> : <p className="no-print">Choose a class to make its codes and print the slips.</p>}
    </>
  )
}
