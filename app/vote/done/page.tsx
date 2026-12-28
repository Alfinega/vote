import Image from 'next/image'

export default function Done() {
  return (
    <main className="booth">
      <meta httpEquiv="refresh" content="20;url=/vote" />
      <Image className="crest" src="/logo.jpg" alt="" width={84} height={84} />
      <div className="card stack">
        <h1>Your vote is counted</h1>
        <p>Thank you for voting. The school’s records show that you voted, and they don’t show who you chose.</p>
        <a className="btn-primary" href="/vote">Next voter</a>
      </div>
    </main>
  )
}
