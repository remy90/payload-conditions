'use client'

import { useFormFields, useRowLabel, useTranslation } from '@payloadcms/ui'
import { questionRowLabel } from './helper.js'
import { pageListMessage } from './issueMessages.js'
import { dependentPagesFrom, questionDependentsFingerprint } from './selectors.js'
import { translate } from '../translations/index.js'

export const QuestionRowLabel = () => {
  const { data, rowNumber } = useRowLabel<{ id?: string | null; label?: string | null }>()
  const { t } = useTranslation()
  const label = questionRowLabel(data?.label, rowNumber, { t })
  const questionId = data?.id ?? ''
  // The selector returns a string, so this row re-renders only when its own dependents change.
  const dependents = dependentPagesFrom(
    useFormFields(([fields]) =>
      questionId ? questionDependentsFingerprint(fields, questionId) : '',
    ),
  )
  return (
    <>
      <span
        className="row-label"
        style={{
          display: 'block',
          minWidth: 0,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}
      >
        {label}
      </span>
      {dependents.length > 0 && (
        <span
          data-used-by="true"
          title={pageListMessage(
            { t },
            dependents.map((page) => page + 1),
          )}
          style={{
            marginInlineStart: 'auto',
            flexShrink: 0,
            whiteSpace: 'nowrap',
            color: 'var(--theme-elevation-500)',
          }}
        >
          {translate({ t }, 'usedByPages', { count: dependents.length })}
        </span>
      )}
    </>
  )
}
