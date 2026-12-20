'use client'

import { useEffect, useState } from 'react'
import { useFormFields, useTranslation } from '@payloadcms/ui'
import { blocksField, snapshotFingerprint } from './diagnostics.js'
import { useDiagnostics, useDiagnosticsStore } from './diagnosticsHooks.js'
import { blockedPagesMessage, issueMessage, jumpToPageMessage } from './issueMessages.js'
import { translate, type TranslationContext } from '../translations/index.js'

/** Payload gives each block row the id `pages-row-<index>`. */
const jumpToPage = (pageNumber: number) => {
  const row = document.getElementById(`${blocksField}-row-${pageNumber - 1}`)
  if (!row) return
  row.scrollIntoView({ behavior: 'smooth', block: 'start' })
  row.querySelector<HTMLElement>('button, [tabindex]')?.focus({ preventScroll: true })
  const previous = row.style.outline
  row.style.outline = '2px solid var(--theme-warning-500)'
  setTimeout(() => {
    row.style.outline = previous
  }, 1500)
}

const BannerItem = ({
  pageNumber,
  text,
  detail,
  context,
}: {
  pageNumber: number
  text: string
  detail?: string
  context: TranslationContext
}) => (
  <li style={{ display: 'flex', gap: 'var(--base)', alignItems: 'baseline' }}>
    <span style={{ flex: 1 }}>
      {`${translate(context, 'pageNumber', { number: pageNumber })}: ${text}`}
      {detail && <small style={{ display: 'block' }}>{detail}</small>}
    </span>
    <button type="button" onClick={() => jumpToPage(pageNumber)}>
      {jumpToPageMessage(context, pageNumber)}
    </button>
  </li>
)

export const LogicHealthBanner = () => {
  const { t } = useTranslation()
  const context = { t }
  const fingerprint = useFormFields(([fields]) => snapshotFingerprint(fields))
  const diagnosticsStore = useDiagnosticsStore()
  const diagnostics = useDiagnostics()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    diagnosticsStore.setSnapshot(fingerprint)
  }, [fingerprint])
  useEffect(() => () => diagnosticsStore.reset(), [])

  if (!diagnostics || (diagnostics.roots.length === 0 && diagnostics.incompleteCount === 0))
    return null

  const parts: string[] = []
  if (diagnostics.roots.length > 0) {
    let text = translate(context, 'logicIssueCount', { count: diagnostics.roots.length })
    if (diagnostics.blockedPageCount > 0)
      text += ` (${translate(context, 'blockingPagesCount', { count: diagnostics.blockedPageCount })})`
    parts.push(text)
  }
  if (diagnostics.incompleteCount > 0)
    parts.push(
      translate(context, 'incompleteConditionCount', { count: diagnostics.incompleteCount }),
    )

  return (
    <div
      style={{
        border: '1px solid var(--theme-warning-500)',
        borderRadius: 'var(--style-radius-s)',
        padding: 'calc(var(--base) * 0.5) var(--base)',
        marginBlockEnd: 'var(--base)',
        background: 'var(--theme-warning-100)',
        color: 'var(--theme-warning-800)',
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{
          background: 'none',
          border: 0,
          padding: 0,
          color: 'inherit',
          textAlign: 'start',
          cursor: 'pointer',
          fontWeight: 600,
          display: 'block',
          width: '100%',
        }}
      >
        {`⚠️ ${parts.join(' · ')}`}
      </button>
      {open && (
        <ul style={{ listStyle: 'none', margin: 'calc(var(--base) * 0.5) 0 0', padding: 0 }}>
          {diagnostics.roots.map(({ pageId, pageNumber, issue, blockedPageIds }, index) => (
            <BannerItem
              key={`${pageId}-${index}`}
              pageNumber={pageNumber}
              text={issueMessage(context, issue, diagnostics.labels, blockedPageIds.length)}
              detail={
                blockedPageIds.length > 0
                  ? blockedPagesMessage(context, diagnostics.labels, blockedPageIds)
                  : undefined
              }
              context={context}
            />
          ))}
          {diagnostics.incomplete.map(({ pageId, pageNumber, count }) => (
            <BannerItem
              key={`incomplete-${pageId}`}
              pageNumber={pageNumber}
              text={translate(context, 'incompleteConditionCount', { count })}
              context={context}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
