import { int, when, type Search } from '@/components/ui'
import { requireActor } from '@/lib/auth'
import { listLog } from '@/lib/elections'

const WORDS: Record<string, string> = {
  'election.create': 'Started an election', 'election.edit': 'Changed an election', 'election.delete': 'Deleted a draft', 'election.submit': 'Sent for approval', 'election.approve': 'Approved', 'election.return': 'Sent back for changes',
  'election.extend': 'Extended voting', 'election.cancel': 'Cancelled', 'election.close-early': 'Closed early', 'election.count': 'Counted the votes', 'post.add': 'Added a post', 'post.remove': 'Removed a post',
  'candidate.add': 'Added a candidate', 'candidate.remove': 'Removed a candidate', 'code.issue': 'Made codes', 'code.replace': 'Replaced a code', 'results.export': 'Downloaded the results',
  'staff.create': 'Added staff', 'staff.change': 'Changed staff', 'staff.reset-password': 'Reset a password', 'staff.change-password': 'Changed their password',
}
export default async function Activity({ searchParams }: { searchParams: Search }) {
  await requireActor('admin')
  const list = await listLog(int((await searchParams).before) ?? null, null)
  return (
    <>
      <h1>Activity</h1><p>Entries can’t be edited or deleted. Voting itself is never listed here.</p>
      <div className="card tablewrap"><table><thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead>
        <tbody>{list.map((l) => <tr key={l.id}><td>{when(l.at)}</td><td>{l.actor_name ?? 'Setup'}</td><td>{WORDS[l.action] ?? l.action}</td><td>{[l.election, l.student, l.detail].filter(Boolean).join('. ')}</td></tr>)}</tbody></table></div>
      {list.length === 100 && <p><a href={`?before=${list.at(-1)!.id}`}>Older entries</a></p>}
    </>
  )
}
