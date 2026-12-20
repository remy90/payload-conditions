'use client'

import type { ComponentProps } from 'react'
import type { BlockRowLabelClientComponent } from 'payload'
import { SectionTitle, useConfig, useFormFields, useRowLabel, useTranslation } from '@payloadcms/ui'
import { usePageStatus, usePageTooltip } from '../condition/diagnostics.js'
import { rowString } from '../condition/formIndex.js'
import { rowCount } from '../condition/formState.js'
import { pageListMessage, pageStatusMessage, type PageStatus } from '../condition/issueMessages.js'
import { dependentPagesFrom, pageDependentsFingerprint } from '../condition/selectors.js'
import { showBlockName } from './blockName.js'
import { translate } from '../translations/index.js'

const statusPill = (
  status: string,
): { status: PageStatus; color: string } | undefined => {
  if (status === 'root')
    return { status: { kind: 'unreachable' }, color: 'var(--theme-error-500)' }
  if (status === 'incomplete')
    return { status: { kind: 'incomplete' }, color: 'var(--theme-warning-500)' }
  if (status.startsWith('blocked:'))
    return {
      status: { kind: 'blocked', page: Number(status.slice('blocked:'.length)) },
      color: 'var(--theme-warning-500)',
    }
  return undefined
}

type BlockRowLabelClientProps = ComponentProps<BlockRowLabelClientComponent>

export const QuestionnairePageRowLabel = ({
  field,
  blockType,
  readOnly = false,
}: BlockRowLabelClientProps) => {
  const { path, rowNumber, data } = useRowLabel<{ blockType?: string }>()
  const { config } = useConfig()
  const { t } = useTranslation()
  // Payload 3.94 supplies blockType only to server labels; client labels also read row data.
  const nameEnabled = showBlockName(field, blockType ?? data?.blockType, config.blocksMap)
  const questions = useFormFields(([fields]) => rowCount(fields, `${path}.questions`))
  const groups = useFormFields(([fields]) => rowCount(fields, `${path}.conditionGroups`))
  const pageId = useFormFields(([fields]) => {
    const split = path.lastIndexOf('.')
    return rowString(fields, path.slice(0, split), Number(path.slice(split + 1)), 'id') ?? ''
  })
  const status = usePageStatus(pageId || undefined)
  const tooltip = usePageTooltip({ t }, pageId || undefined)
  const dependents = dependentPagesFrom(
    useFormFields(([fields]) => pageDependentsFingerprint(fields, path)),
  )
  const titleError = useFormFields(([fields]) => fields[`${path}.blockName`]?.errorMessage)

  const pill = statusPill(status)

  return (
    <>
      <span className="blocks-field__block-number">
        {String((rowNumber ?? 0) + 1).padStart(2, '0')}
      </span>
      {nameEnabled && (
        <>
          <SectionTitle path={`${path}.blockName`} readOnly={readOnly} />
          {titleError && (
            <span role="alert" style={{ color: 'var(--theme-error-500)' }}>
              {titleError}
            </span>
          )}
        </>
      )}
      {pill && (
        <span
          data-status={status}
          title={tooltip}
          style={{ flexShrink: 0, whiteSpace: 'nowrap', color: pill.color }}
        >
          {`⚠️ ${pageStatusMessage({ t }, pill.status)}`}
        </span>
      )}
      <span
        style={{
          marginInlineStart: 'auto',
          flexShrink: 0,
          whiteSpace: 'nowrap',
          color: 'var(--theme-elevation-500)',
        }}
      >
        {translate({ t }, 'questionCount', {
          count: questions,
        })}
        {groups > 0 && ` · ${translate({ t }, 'groupCount', { count: groups })}`}
      </span>
      {dependents.length > 0 && (
        <span
          data-used-by="true"
          title={pageListMessage(
            { t },
            dependents.map((page) => page + 1),
          )}
          style={{ flexShrink: 0, whiteSpace: 'nowrap', color: 'var(--theme-elevation-500)' }}
        >
          {`· ${translate({ t }, 'usedByPages', { count: dependents.length })}`}
        </span>
      )}
    </>
  )
}
