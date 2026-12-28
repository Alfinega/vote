import Image from 'next/image'
import { clock } from '@/components/ui'
import { currentVoter } from '@/lib/auth'
import { rows } from '@/lib/db'
import { Ballot, type Post } from './Ballot'

type Row = { post_id: number; post: string; seats: number; candidate_id: number; name: string; class_name: string; statement: string | null }
const ENDED = {
  voted: ['Your vote is counted', 'You can’t vote again in this election. Hand over to the next voter.'],
  closed: ['Voting has closed', 'Ballots can’t be cast any more.'],
  expired: ['Your sign-in has ended', 'If you haven’t voted yet, go to the election desk. They can give you a new code.'],
  none: ['Enter your code first', 'You need the code on your slip to open a ballot.'],
} as const

export default async function BallotPage() {
  const voter = await currentVoter()
  if (voter?.state !== 'voting') {
    const [title, body] = ENDED[voter?.state ?? 'none']
    return <main className="booth"><div className="card stack"><h1>{title}</h1><p>{body}</p><a className="btn-primary" href="/vote">Voting booth</a></div></main>
  }
  const posts: Post[] = []
  for (const r of await rows<Row>('select * from voting.ballot($1)', [voter.token])) {
    let p = posts.find((x) => x.id === r.post_id)
    if (!p) posts.push((p = { id: r.post_id, title: r.post, seats: r.seats, candidates: [] }))
    p.candidates.push({ id: r.candidate_id, name: r.name, className: r.class_name, statement: r.statement })
  }
  return (
    <>
      <header className="paper-top"><div>
        <Image src="/logo.jpg" alt="" width={40} height={40} />
        <div><h1>{voter.title}</h1><p>Voting as {voter.name}, {voter.class_name}. Finish by {clock(voter.expires_at)}.</p></div>
      </div></header>
      <Ballot posts={posts} />
    </>
  )
}
