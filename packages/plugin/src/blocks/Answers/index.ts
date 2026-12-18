import type { Block } from 'payload'
import { createYesNoAnswerBlock } from './yesNo.js'
import { createTextAnswerBlock } from './text.js'
import { createChoiceAnswerBlock } from './choice.js'

export const createAnswerBlocks = (localized = false): Block[] => [
  createYesNoAnswerBlock(localized),
  createChoiceAnswerBlock(localized),
  createTextAnswerBlock(localized),
]
