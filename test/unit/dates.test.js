import { test } from 'node:test'
import assert from 'node:assert/strict'
import { friendlyDate } from '../../src/renderer/src/dates.js'

// Local times, so the test works in any time zone.
const now = new Date(2026, 10, 20, 16, 30) // Fri 20 Nov 2026, 4:30 PM
const at = (...parts) => new Date(...parts).toISOString()

test('chat dates read like a person would say them', () => {
  assert.match(friendlyDate(at(2026, 10, 20, 9, 5), now, 'en-US'), /^Today, 9:05\sAM$/)
  assert.equal(friendlyDate(at(2026, 10, 19, 23, 0), now, 'en-US'), 'Yesterday')
  assert.equal(friendlyDate(at(2026, 10, 16, 12, 0), now, 'en-US'), 'Monday')
  assert.equal(friendlyDate(at(2026, 10, 2, 12, 0), now, 'en-US'), 'Nov 2')
  assert.equal(friendlyDate(at(2025, 11, 25, 12, 0), now, 'en-US'), 'Dec 25, 2025')
  assert.equal(friendlyDate('not a date', now, 'en-US'), '')
})
