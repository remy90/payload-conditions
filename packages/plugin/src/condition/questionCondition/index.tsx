'use client'

import { SelectInput, useField, useForm, useFormFields, useTranslation } from '@payloadcms/ui'
import type { TextFieldClientComponent } from 'payload'
import { useMemo } from 'react'
import { labelQuestionOptions } from '../options.js'
import { questionChoicesFrom, questionFingerprint } from '../selectors.js'
import { questionChangeFields, selectedOptionValue } from '../helper.js'
import { translate } from '../../translations/index.js'

export const QuestionCondition: TextFieldClientComponent = ({
  path: fieldPath,
  field,
  readOnly,
}) => {
  const { path, value, showError, disabled } = useField<string | null>({
    potentiallyStalePath: fieldPath,
  })
  const { t } = useTranslation()
  const fingerprint = useFormFields(([fields]) => questionFingerprint(fields, path))
  const { dispatchFields, getFields, setModified } = useForm()
  const options = useMemo(
    () => labelQuestionOptions(questionChoicesFrom(fingerprint), { t }),
    [fingerprint, t],
  )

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
      onChange={(option) => {
        const nextValue = selectedOptionValue(option)
        const formState = questionChangeFields(getFields(), path, value, nextValue)
        if (Object.keys(formState).length) {
          dispatchFields({ type: 'UPDATE_MANY', formState })
          setModified(true)
        }
      }}
      options={options}
      placeholder={translate({ t }, 'selectQuestion')}
      value={value ?? ''}
    />
  )
}
