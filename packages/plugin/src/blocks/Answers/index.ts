import type { Block } from 'payload'
import { createYesNoAnswerBlock, yesNoAnswerBlock } from './yesNo.js'
import { createTextAnswerBlock, textAnswerBlock } from './text.js'
import { createChoiceAnswerBlock, choiceAnswerBlock } from './choice.js'

export const createAnswerBlocks = (localized = false): Block[] => [
  createYesNoAnswerBlock(localized),
  createChoiceAnswerBlock(localized),
  createTextAnswerBlock(localized),
]

export default [yesNoAnswerBlock, choiceAnswerBlock, textAnswerBlock] satisfies Block[]
