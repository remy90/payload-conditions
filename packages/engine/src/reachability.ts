import { optionsOf } from './answerValues.js'
import {
  isUnaryOperator,
  operatorsFor,
  type Condition,
  type Question,
  type Questionnaire,
  type QuestionnaireIssue,
} from './types.js'

export type SourceQuestion = { question: Question; pagePosition: number; optionIds: Set<string> }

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
    state = {
      answered: false,
      empty: false,
      notEquals: new Set(),
      inside: new Set(),
      outside: new Set(),
    }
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

export type Atom = {
  children?: undefined
  source: number
  /** The page whose condition defined this atom. */
  ownerPage: number
  groupId?: string
  conditionId?: string
  questionId: string
  answerId: string
  positive: boolean
  single: boolean
  optionCount: number
  /** Unary atoms constrain whether the question has an answer. */
  unary?: 'answered' | 'empty'
  /** The atom can never hold, such as is_empty on a required question that is always shown. */
  impossible?: boolean
}
export type Formula = Atom | { all: boolean; children: Formula[] }
/** A number is a page position whose own formula must hold. */
type Goals = { goal: Formula | number; next: Goals | undefined }
/** Why one branch of the search failed. Pages are positions. */
export type Failure =
  | { kind: 'blocked'; page: number }
  | { kind: 'impossibleEmpty'; atom: Atom }
  | { kind: 'allOptionsExcluded'; questionId: string; pages: number[] }
  | { kind: 'conflict'; questionId: string; pages: number[] }
/** Each constraint remembers the page that added it. */
type Constraint<Key> = Map<Key, number>
export type Store = {
  pages: Set<number>
  states: Map<
    string,
    {
      positive: Constraint<string>
      negative: Constraint<string>
      answered: Constraint<true>
      empty: Constraint<true>
    }
  >
  /** Alternating sets and the values added to them, for undoing a failed branch. */
  trail: unknown[]
  /** When set, every failed branch is recorded here. */
  failures?: Failure[]
}
const newStore = (failures?: Failure[]): Store => ({
  pages: new Set(),
  states: new Map(),
  trail: [],
  ...(failures ? { failures } : {}),
})

function undo(store: Store, length: number) {
  const { trail } = store
  while (trail.length > length) {
    const value = trail.pop()
    ;(trail.pop() as Constraint<unknown>).delete(value)
  }
}

const firstOwner = (constraint: Constraint<unknown>) => constraint.values().next().value as number

function constrain(atom: Atom, store: Store): boolean {
  const { failures } = store
  if (atom.impossible) {
    failures?.push({ kind: 'impossibleEmpty', atom })
    return false
  }
  let state = store.states.get(atom.questionId)
  if (!state) {
    state = { positive: new Map(), negative: new Map(), answered: new Map(), empty: new Map() }
    store.states.set(atom.questionId, state)
  }
  const { positive, negative, answered, empty } = state
  const conflict = (owner: number) => {
    failures?.push({
      kind: 'conflict',
      questionId: atom.questionId,
      pages: [owner, atom.ownerPage],
    })
    return false
  }
  if (atom.unary === 'empty') {
    // Every other condition on the question needs an answer.
    if (answered.size) return conflict(firstOwner(answered))
    if (positive.size) return conflict(firstOwner(positive))
    if (negative.size) return conflict(firstOwner(negative))
    if (!empty.size) {
      empty.set(true, atom.ownerPage)
      store.trail.push(empty, true)
    }
    return true
  }
  if (empty.size) return conflict(firstOwner(empty))
  if (atom.unary === 'answered') {
    if (!answered.size) {
      answered.set(true, atom.ownerPage)
      store.trail.push(answered, true)
    }
    return true
  }
  const answer = atom.answerId
  if (atom.positive) {
    if (negative.has(answer)) return conflict(negative.get(answer) as number)
    if (positive.has(answer)) return true
    if (atom.single && positive.size) return conflict(firstOwner(positive))
    positive.set(answer, atom.ownerPage)
    store.trail.push(positive, answer)
    return true
  }
  if (positive.has(answer)) return conflict(positive.get(answer) as number)
  if (negative.has(answer)) return true
  // Any condition needs an answer, so excluding every option leaves none to give.
  if (!positive.size && negative.size + 1 >= atom.optionCount) {
    failures?.push({
      kind: 'allOptionsExcluded',
      questionId: atom.questionId,
      pages: [...negative.values(), atom.ownerPage],
    })
    return false
  }
  negative.set(answer, atom.ownerPage)
  store.trail.push(negative, answer)
  return true
}

const searchLimit = 100_000
const totalLimit = 5_000_000

/**
 * Finds pages that no set of answers can make visible. A condition matches only while its
 * source page is visible, so each page inherits the conditions of the pages it reads from.
 * The search backtracks over `any` alternatives and is exact within its step limits; a page
 * whose search runs out of steps is left unreported. Each unreachable page comes with the
 * failures recorded while its branches were tried, in the order they happened.
 */
export function unreachablePages(formulas: (Formula | undefined)[]): Map<number, Failure[]> {
  return solve(formulas).failuresByPage
}

/**
 * Runs the same pass as `unreachablePages`. With a target position it stops after that page
 * and also returns the answers' constraints that make the target visible, when it can.
 */
export function solve(
  formulas: (Formula | undefined)[],
  target?: number,
): { failuresByPage: Map<number, Failure[]>; solution?: Store } {
  const unreachable = new Set<number>()
  const failuresByPage = new Map<number, Failure[]>()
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
        if (!shown) store.failures?.push({ kind: 'blocked', page: goal.source })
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
  let solution: Store | undefined
  for (const [position, formula] of formulas.entries()) {
    if (target !== undefined && position > target) break
    if (!formula) {
      if (position === target) solution = newStore()
      continue
    }
    if (search(position, shared)) {
      if (position === target) {
        const fresh = newStore()
        if (search(position, fresh)) solution = fresh
      }
      continue
    }
    // This search already runs for every page that reaches it. It also keeps the reasons
    // its branches failed, so a page that turns out unreachable can be explained.
    const failures: Failure[] = []
    const own = newStore(failures)
    const found = search(position, own)
    if (found === false) {
      unreachable.add(position)
      failuresByPage.set(position, failures)
    } else if (found && position === target) solution = own
  }
  return { failuresByPage, ...(solution ? { solution } : {}) }
}

/**
 * Turns each page's conditions into a formula for the solver. Condition problems are
 * pushed onto `issues` as they are found.
 */
export function buildFormulas(
  questionnaire: Questionnaire,
  sources: ReadonlyMap<string, SourceQuestion>,
  issues: QuestionnaireIssue[],
): (Formula | undefined)[] {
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
            ownerPage: pagePosition,
            ...(group.id === undefined ? {} : { groupId: group.id }),
            ...(condition.id === undefined ? {} : { conditionId: condition.id }),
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
  return formulas
}

/** The first page that owns a question with this ID wins, as in `checkQuestionnaire`. */
export function sourcesOf(questionnaire: Questionnaire): Map<string, SourceQuestion> {
  const sources = new Map<string, SourceQuestion>()
  for (const [pagePosition, page] of questionnaire.pages.entries())
    for (const question of page.questions)
      if (!sources.has(question.id))
        sources.set(question.id, {
          question,
          pagePosition,
          optionIds: new Set(optionsOf(question.answer).map((option) => option.id)),
        })
  return sources
}
