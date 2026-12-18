'use client'

import { SelectInput, useField, useFormFields, useTranslation } from '@payloadcms/ui'
import type { TextFieldClientComponent } from 'payload'
import { isUnaryOperator, operators } from '@remy90/payload-conditions-engine'
import { useEffect, useMemo } from 'react'
import { answerFingerprint, answerOptionsFrom } from '../selectors.js'
import { selectedOptionValue } from '../helper.js'
import { translate } from '../../translations/index.js'

export const AnswerCondition: TextFieldClientComponent = ({ path: fieldPath, field, readOnly }) => {
  const { path, value, setValue, showError, disabled } = useField<string | null>({
    potentiallyStalePath: fieldPath,
  })
  const { t } = useTranslation()
  const fingerprint = useFormFields(([fields]) => answerFingerprint(fields, path))
  const options = useMemo(() => answerOptionsFrom(fingerprint), [fingerprint])
  const operatorPath = `${path.slice(0, path.lastIndexOf('.'))}.operator`
  const unary = useFormFields(([fields]) => {
    const operator = fields[operatorPath]?.value
    return operators.some((known) => known === operator && isUnaryOperator(known))
  })
  const stored = value ? value : null
  const clearable = unary && stored !== null && !readOnly && !disabled
  useEffect(() => {
    if (clearable) setValue(null)
  }, [clearable, setValue])

  if (unary) return null

  return (
    <SelectInput
      name={field.name}
      path={path}
      label={field.label}
      required={field.required}
      readOnly={readOnly || disabled}
      description={field.admin?.description}
      localized={field.localized}
      showError={showError}
      isClearable
      onChange={(option) => setValue(selectedOptionValue(option))}
      options={options}
      placeholder={translate({ t }, 'selectAnswer')}
      value={value ?? ''}
    />
  )
}
