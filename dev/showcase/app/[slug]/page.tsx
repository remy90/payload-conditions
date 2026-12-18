import { notFound } from 'next/navigation'
import { ShowcaseQuestionnaire } from './ShowcaseQuestionnaire'

export const dynamicParams = false

export function generateStaticParams() {
  return [{ slug: 'trip' }, { slug: 'feedback' }]
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (slug !== 'trip' && slug !== 'feedback') notFound()
  return <ShowcaseQuestionnaire slug={slug} />
}
