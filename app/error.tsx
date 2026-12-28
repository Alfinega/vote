'use client'
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="booth"><div className="card stack">
      <h1>The page didn’t load</h1><p>Check the internet connection, then load it again. A vote that was already sent is safe and can’t count twice.</p>
      <button className="btn-primary" onClick={reset}>Load again</button>
    </div></main>
  )
}
