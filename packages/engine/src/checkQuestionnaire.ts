import { labelKey } from './labelKey.js'
import {
  isUnaryOperator,
  operatorsFor,
  type Condition,
  type Question,
  type Questionnaire,
  type QuestionnaireIssue,
} from './types.js'

type Constraints = {
  answered: boolean
  empty: boolean
  equals?: string
  notEquals: Set<string>
  inside: Set<string>
  outside: Set<string>
}

function contradicts(condition: Condition, constraints: Map<string, Constraints>): boolean {
  let state = constraints.get(condition.questionId)
  if (!state) {
    state = { answered: false, empty: false, notEquals: new Set(), inside: new Set(), outside: new Set() }
    constraints.set(condition.questionId, state)
  }
  const answer = condition.answerId ?? ''
  switch (condition.operator) {
    case 'is_answered':
      state.answered = true
      return state.empty
    case 'is_empty':
      state.empty = true
      return state.answered
    case 'equals': {
      const conflict =
        (state.equals !== undefined && state.equals !== answer) || state.notEquals.has(answer)
      state.equals = answer
      return conflict
    }
    case 'not_equals':
      state.notEquals.add(answer)
      return state.equals === answer
    case 'in':
      state.inside.add(answer)
      return state.outside.has(answer)
    case 'not_in':
      state.outside.add(answer)
      return state.inside.has(answer)
    default:
      return false
  }
}

type Atom = {
  children?: undefined
  source: number
  questionId: string
  answerId: string
  positive: boolean
  single: boolean
  optionCount: number
  /** Unary atoms constrain whether the question has an answer, not which one. */
  unary?: 'answered' | 'empty'
  /** The atom can never hold, such as is_empty on a required question that is always shown. */
  impossible?: boolean
}
type Formula = Atom | { all: boolean; children: Formula[] }
/** A number is a page position whose own formula must hold. */
type Goals = { goal: Formula | number; next: Goals | undefined }
type Store = {
  pages: Set<number>
  states: Map<string, { positive: Set<string>; negative: Set<string>; answered: Set<true>; empty: Set<true> }>
  /** Alternating sets and the values added to them, for undoing a failed branch. */
  trail: unknown[]
}
const newStore = (): Store => ({ pages: new Set(), states: new Map(), trail: [] })

function undo(store: Store, length: number) {
  const { trail } = store
  while (trail.length > length) {
    const value = trail.pop()
    ;(trail.pop() as Set<unknown>).delete(value)
  }
}

function constrain(atom: Atom, store: Store): boolean {
  if (atom.impossible) return false
  let state = store.states.get(atom.questionId)
  if (!state) {
    state = { positive: new Set(), negative: new Set(), answered: new Set(), empty: new Set() }
    store.states.set(atom.questionId, state)
  }
  const { positive, negative, answered, empty } = state
  if (atom.unary === 'empty') {
    // Every other condition on the question needs an answer.
    if (answered.size || positive.size || negative.size) return false
    if (!empty.size) {
      empty.add(true)
      store.trail.push(empty, true)
    }
    return true
  }
  if (empty.size) return false
  if (atom.unary === 'answered') {
    if (!answered.size) {
      answered.add(true)
      store.trail.push(answered, true)
    }
    return true
  }
  const answer = atom.answerId
  if (atom.positive) {
    if (negative.has(answer)) return false
    if (positive.has(answer)) return true
    if (atom.single && positive.size) return false
    positive.add(answer)
    store.trail.push(positive, answer)
    return true
  }
  if (positive.has(answer)) return false
  if (negative.has(answer)) return true
  // Any condition needs an answer, so excluding every option leaves none to give.
  if (!positive.size && negative.size + 1 >= atom.optionCount) return false
  negative.add(answer)
  store.trail.push(negative, answer)
  return true
}

const searchLimit = 100_000
const totalLimit = 5_000_000

/**
 * Finds pages that no set of answers can make visible. A condition matches only while its
 * source page is visible, so each page inherits the conditions of the pages it reads from.
 * The search backtracks over `any` alternatives and is exact within its step limits; a page
 * whose search runs out of steps is left unreported.
 */
function unreachablePages(formulas: (Formula | undefined)[]): number[] {
  const unreachable = new Set<number>()
  let steps = 0

  function search(position: number, store: Store): boolean | undefined {
    const limit = Math.min(steps + searchLimit, totalLimit)
    const base = store.trail.length
    const choices: { children: Formula[]; next: number; rest: Goals | undefined; mark: number }[] =
      []
    let goals: Goals | undefined = { goal: position, next: undefined }
    while (goals) {
      if (++steps > limit) {
        undo(store, base)
        return undefined
      }
      const goal: Formula | number = goals.goal
      goals = goals.next
      let possible = true
      if (typeof goal === 'number') {
        if (!store.pages.has(goal)) {
          store.pages.add(goal)
          store.trail.push(store.pages, goal)
          const formula: Formula | undefined = formulas[goal]
          if (formula) goals = { goal: formula, next: goals }
        }
      } else if (goal.children === undefined) {
        // An empty question may sit on a hidden page, so is_empty does not need its page shown.
        const shown = goal.unary === 'empty' || !unreachable.has(goal.source)
        possible = shown && constrain(goal, store)
        if (possible && goal.unary !== 'empty') goals = { goal: goal.source, next: goals }
      } else if (goal.all) {
        for (const child of goal.children) goals = { goal: child, next: goals }
      } else {
        choices.push({ children: goal.children, next: 1, rest: goals, mark: store.trail.length })
        goals = { goal: goal.children[0], next: goals }
      }
      while (!possible) {
        const choice = choices[choices.length - 1]
        if (!choice) {
          undo(store, base)
          return false
        }
        undo(store, choice.mark)
        if (choice.next < choice.children.length) {
          goals = { goal: choice.children[choice.next++], next: choice.rest }
          possible = true
        } else choices.pop()
      }
    }
    return true
  }

  // Most pages agree with the answers that reach the pages before them, so try those
  // first. A page that conflicts with them gets its own search from a clean slate.
  const shared = newStore()
  formulas.forEach((formula, position) => {
    if (!formula || search(position, shared)) return
    if (search(position, newStore()) === false) unreachable.add(position)
  })
  return [...unreachable]
}

export function checkQuestionnaire(questionnaire: Questionnaire): QuestionnaireIssue[] {
  const issues: QuestionnaireIssue[] = []
  if (!questionnaire.pages.length) issues.push({ code: 'noPages', message: 'Add a page.' })
  if (!questionnaire.title.trim())
    issues.push({ code: 'blankText', message: 'Enter a questionnaire title.' })
  const names = new Set<string>()
  const ids = new Set<string>()
  const sources = new Map<
    string,
    { question: Question; pagePosition: number; optionIds: Set<string> }
  >()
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
      const options =
        answer.type === 'yesNo'
          ? [answer.yes, answer.no]
          : answer.type === 'choice'
            ? answer.options
            : []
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
  const formulas: (Formula | undefined)[] = []
  for (const [pagePosition, page] of questionnaire.pages.entries()) {
    const groups: Formula[] = []
    for (const group of page.conditionGroups) {
      if (!group.conditions.length) continue
      const constraints = new Map<string, Constraints>()
      const atoms: Formula[] = []
      // A condition with a reference issue has its own error and leaves reachability open.
      let open = false
      for (const condition of group.conditions) {
        const location = {
          pageId: page.id,
          questionId: condition.questionId,
          ...(group.id === undefined ? {} : { groupId: group.id }),
          ...(condition.id === undefined ? {} : { conditionId: condition.id }),
        }
        if (group.match === 'all' && contradicts(condition, constraints))
          issues.push({
            code: 'contradiction',
            message: 'These conditions cannot all match.',
            ...location,
          })
        const source = sources.get(condition.questionId)
        if (!source) {
          open = true
          issues.push({
            code: 'unknownQuestion',
            message: 'The source question does not exist.',
            ...location,
          })
          continue
        }
        let valid = source.pagePosition < pagePosition
        if (source.pagePosition === pagePosition)
          issues.push({
            code: 'samePageQuestion',
            message: 'Choose a question on an earlier page.',
            ...location,
          })
        if (source.pagePosition > pagePosition)
          issues.push({
            code: 'laterQuestion',
            message: 'Choose a question on an earlier page.',
            ...location,
          })
        const unary = isUnaryOperator(condition.operator)
        if (source.question.answer.type === 'text' && !unary) {
          open = true
          issues.push({
            code: 'unsupportedSource',
            message: 'Text questions cannot control page visibility.',
            ...location,
          })
          continue
        }
        if (!unary && !source.optionIds.has(condition.answerId ?? '')) {
          valid = false
          issues.push({
            code: 'unknownAnswer',
            message: 'The source option does not exist.',
            ...location,
          })
        }
        if (!operatorsFor(source.question.answer).includes(condition.operator)) {
          valid = false
          issues.push({
            code: 'operatorMismatch',
            message: 'Choose an operator supported by the source answer.',
            ...location,
          })
        }
        if (valid)
          atoms.push({
            source: source.pagePosition,
            questionId: condition.questionId,
            answerId: condition.answerId ?? '',
            ...(condition.operator === 'is_answered' ? { unary: 'answered' as const } : {}),
            ...(condition.operator === 'is_empty'
              ? {
                  unary: 'empty' as const,
                  impossible:
                    source.question.required &&
                    !questionnaire.pages[source.pagePosition].skippable &&
                    formulas[source.pagePosition] === undefined,
                }
              : {}),
            positive: condition.operator === 'equals' || condition.operator === 'in',
            single: condition.operator === 'equals' || condition.operator === 'not_equals',
            optionCount: source.optionIds.size,
          })
        else open = true
      }
      if (group.match === 'all') groups.push({ all: true, children: atoms })
      else if (!open) groups.push({ all: false, children: atoms })
      else if (page.match !== 'all') groups.push({ all: true, children: [] })
    }
    formulas.push(groups.length ? { all: page.match === 'all', children: groups } : undefined)
  }
  for (const position of unreachablePages(formulas))
    issues.push({
      code: 'unreachablePage',
      message: 'This page can never become visible.',
      pageId: questionnaire.pages[position].id,
    })
  return issues
}
