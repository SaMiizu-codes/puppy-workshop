import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isSlashCommand } from '../../src/shared/slash-commands.js'

test('anything Code Puppy would treat as a slash command is caught', () => {
  const sneaky = [
    '/set yolo_mode true',
    '/',
    '/help',
    '   /agent',
    '\n\t/set x 1',
    '\u00a0/set x 1', // no-break space
    '\u3000/set x 1', // ideographic space
    '\u001c/set x 1', // Python strips these "file separator" controls, JavaScript doesn't
    '\u0085/set x 1', // next line
    '\u200b/set x 1', // zero-width space
    '\ufeff/set x 1', // byte order mark
    '\u0000/set x 1',
  ]
  for (const text of sneaky) assert.equal(isSlashCommand(text), true, JSON.stringify(text))
})

test('ordinary messages, even ones mentioning commands, are fine', () => {
  for (const text of ['hello', 'what does /set do?', 'a/b', '\\set', 'x /help', '', '   ']) {
    assert.equal(isSlashCommand(text), false, JSON.stringify(text))
  }
})

test('non-text is never mistaken for a command', () => {
  for (const value of [null, undefined, 42, ['/set'], { text: '/set' }]) assert.equal(isSlashCommand(value), false)
})
