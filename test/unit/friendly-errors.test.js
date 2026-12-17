// Provider errors in plain words, with honest next steps and no guessed reset times.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { friendlyError, resetTimeOf } from '../../src/shared/friendly-errors.js'

const NOW = new Date('2026-12-12T10:00:00Z')

test('usage and rate limits offer another model, never switch by themselves', () => {
  for (const raw of [
    'status_code: 429, model_name: claude-opus, body: {"type":"rate_limit_error"}',
    'Claude Code usage limit reached. Your limit resets at 2026-12-12T15:00:00Z',
    'You exceeded your current quota (insufficient_quota)',
    'RESOURCE_EXHAUSTED',
  ]) {
    const explained = friendlyError(raw, { now: NOW })
    assert.equal(explained.kind, 'usage-limit', raw)
    assert.ok(explained.actions.includes('switch-model'))
    assert.equal(explained.technical, raw, 'the original text is kept for details')
  }
})

test('a reset time is shown only when the provider gave one', () => {
  assert.equal(friendlyError('usage limit reached; resets at 2026-12-12T15:00:00Z', { now: NOW }).resetAt, '2026-12-12T15:00:00.000Z')
  assert.equal(friendlyError('429 Too Many Requests, retry-after: 120', { now: NOW }).resetAt, '2026-12-12T10:02:00.000Z')
  assert.equal(friendlyError('rate limit; please try again in 5 minutes', { now: NOW }).resetAt, '2026-12-12T10:05:00.000Z')
  assert.equal(friendlyError('429 rate limited', { now: NOW }).resetAt, null)
  assert.equal(resetTimeOf('"resets_at": 1797084000'), new Date(1797084000 * 1000).toISOString())
  assert.equal(friendlyError('401 Unauthorized; resets at 2026-12-12T15:00:00Z').resetAt, null, 'only usage limits carry a reset time')
})

test('sign-in, overload, network, context, model and engine problems', () => {
  const kind = (raw) => friendlyError(raw).kind
  assert.equal(kind('status_code: 401, invalid x-api-key'), 'auth')
  assert.equal(kind('OAuth token has expired. Please sign in again.'), 'auth')
  assert.equal(kind('status_code: 529, overloaded_error'), 'overloaded')
  assert.equal(kind('503 Service Unavailable'), 'overloaded')
  assert.equal(kind('httpx.ConnectError: [Errno 11001] getaddrinfo failed'), 'network')
  assert.equal(kind('prompt is too long: 220000 tokens > 200000 maximum'), 'context')
  assert.equal(kind('Choose a model with -m PROVIDER:NAME'), 'no-model')
  assert.equal(kind('Code Puppy stopped unexpectedly (exit code 1).'), 'engine')
  assert.equal(kind('something odd'), 'unknown')
  assert.equal(friendlyError('').kind, 'unknown')
  assert.ok(friendlyError('prompt is too long').actions.includes('compact'))
})
