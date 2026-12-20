import { optionsOf } from './answerValues.js'
import { labelKey } from './labelKey.js'
import { buildFormulas, unreachablePages, type SourceQuestion } from './reachability.js'
import type { Questionnaire, QuestionnaireIssue } from './types.js'

export function checkQuestionnaire(questionnaire: Questionnaire): QuestionnaireIssue[] {
  const issues: QuestionnaireIssue[] = []
  if (!questionnaire.pages.length) issues.push({ code: 'noPages', message: 'Add a page.' })
  if (!questionnaire.title.trim())
    issues.push({ code: 'blankText', message: 'Enter a questionnaire title.' })
  const names = new Set<string>()
  const ids = new Set<string>()
  const sources = new Map<string, SourceQuestion>()
  function checkId(id: string, location: Omit<QuestionnaireIssue, 'code' | 'message'>) {
    if (ids.has(id))
      issues.push({
        code: 'duplicateId',
        message: 'Ids must be unique across pages, questions and options.',
        ...location,
      })
    ids.add(id)
  }
  for (const [pagePosition, page] of questionnaire.pages.entries()) {
    const location = { pageId: page.id }
    checkId(page.id, location)
    if (!page.questions.length)
      issues.push({ code: 'emptyPage', message: 'Add a question.', ...location })
    if (page.title !== undefined && !page.title.trim()) {
      issues.push({ code: 'blankText', message: 'Enter a page title.', ...location })
    }
    for (const question of page.questions) {
      const location = { pageId: page.id, questionId: question.id }
      checkId(question.id, location)
      const answer = question.answer
      const options = optionsOf(answer)
      if (!sources.has(question.id))
        sources.set(question.id, {
          question,
          pagePosition,
          optionIds: new Set(options.map((option) => option.id)),
        })
      const labels = new Set<string>()
      for (const option of options) {
        const optionLocation = { ...location, optionId: option.id }
        checkId(option.id, optionLocation)
        const label = labelKey(option.label)
        if (!label)
          issues.push({ code: 'blankText', message: 'Enter an option label.', ...optionLocation })
        if (labels.has(label))
          issues.push({
            code: 'duplicateOptionLabel',
            message: 'Option labels must be unique within a question.',
            ...optionLocation,
          })
        labels.add(label)
      }
      if (names.has(question.name))
        issues.push({
          code: 'duplicateName',
          message: 'Question names must be unique.',
          ...location,
        })
      names.add(question.name)
      if (!/^[a-z][a-z0-9_]*$/.test(question.name))
        issues.push({
          code: 'invalidName',
          message:
            'Use a lowercase name starting with a letter, followed by letters, digits or underscores.',
          ...location,
        })
      if (!question.label.trim())
        issues.push({ code: 'blankText', message: 'Enter a question label.', ...location })
    }
    for (const group of page.conditionGroups) {
      if (!group.conditions.length)
        issues.push({
          code: 'emptyGroup',
          message: 'Add a condition.',
          ...location,
          ...(group.id === undefined ? {} : { groupId: group.id }),
        })
    }
  }
  const formulas = buildFormulas(questionnaire, sources, issues)
  for (const position of unreachablePages(formulas))
    issues.push({
      code: 'unreachablePage',
      message: 'This page can never become visible.',
      pageId: questionnaire.pages[position].id,
    })
  return issues
}
