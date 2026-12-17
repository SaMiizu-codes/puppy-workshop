import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tidyReplyText } from '../../src/renderer/src/tidy-text.js'

test('closes the gap a stripped emoji leaves behind (the real bug)', () => {
  assert.equal(
    tidyReplyText("Hey Alex!  Sir Biscuit the Brave is wagging his tail"),
    'Hey Alex! Sir Biscuit the Brave is wagging his tail',
  )
})

// Emojis are written as escapes: Code Puppy's emoji_filter strips literal ones from file writes.
const PUPPY = '\u{1F436}'
const SPARKLES = '\u2728'
const FAMILY = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}' // joined with zero-width joiners
const HEART = '\u2764\uFE0F' // with variation selector

test('keeps emojis that do arrive, including multi-part ones', () => {
  const text = `Hey Alex! ${PUPPY} Ready? ${SPARKLES}${FAMILY} ${HEART}`
  assert.equal(tidyReplyText(text), text)
})

test('collapses gaps next to emojis without removing them', () => {
  assert.equal(tidyReplyText(`Woof  ${PUPPY}  woof`), `Woof ${PUPPY} woof`)
})

test('drops spaces left at the very start of a reply', () => {
  assert.equal(tidyReplyText('  Hello!'), 'Hello!')
})

test('never touches fenced code blocks', () => {
  const text = 'Here:\n```js\nconst a  = 1   // aligned\n    indented()\n```\nDone  now.'
  assert.equal(tidyReplyText(text), 'Here:\n```js\nconst a  = 1   // aligned\n    indented()\n```\nDone now.')
})

test('never touches inline code', () => {
  assert.equal(tidyReplyText('Run  `a  b`  please'), 'Run `a  b` please')
})

test('keeps line indentation, newlines and tabs', () => {
  const text = 'List:\n  - one\n  - two\n\nTab\there'
  assert.equal(tidyReplyText(text), text)
})

test('only ever removes spaces', () => {
  const samples = ['a  b', '  x  y  ', `é  ${PUPPY}  ${FAMILY}  ü`, '```\n  z  \n```']
  for (const sample of samples) {
    assert.equal(tidyReplyText(sample).replaceAll(' ', ''), sample.replaceAll(' ', ''))
  }
})

test('handles empty text', () => {
  assert.equal(tidyReplyText(''), '')
})
