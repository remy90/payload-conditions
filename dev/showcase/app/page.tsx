import Link from 'next/link'
import { feedback, trip } from '../../src/seed-data'

export default function Home() {
  return (
    <main style={{ fontFamily: 'system-ui', padding: '8vw', fontSize: 24 }}>
      <p>PAYLOAD CONDITIONS / SHOWCASE</p>
      <h1>Choose a questionnaire</h1>
      <p>
        <Link href="/trip/">{trip().title}</Link>
      </p>
      <p>
        <Link href="/feedback/">{feedback('en').title}</Link>
      </p>
    </main>
  )
}
