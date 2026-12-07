// The screenshot session state machine: how the desktop button reads the plugin's
// /shot/api/state, and when the wait ends.
//
// The plugin's own client (dsh-screenshot 2.1.4) is the reference: a session ends as
// soon as the state carries a new marker, whatever the outcome is, and a cancelled
// session ends the wait instead of being polled on.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { awaitCapture, MAX_UNANSWERED_POLLS, sessionOutcome } from '../ui/src/screenshot-session.js'

/** A clock that only moves when the test says so. */
function fakeClock() {
  let now = 1_000_000
  return { now: () => now, advance: ms => { now += ms }, sleep: async ms => { now += ms } }
}

/** A plugin that answers with the given states, one per poll. */
function plugin(states, { last = { data: 'PNG' } } = {}) {
  const asked = []
  return {
    asked,
    fetchState: async () => {
      asked.push(states[Math.min(asked.length, states.length - 1)])
      return asked[asked.length - 1]
    },
    fetchLast: async () => last,
  }
}

test('a state that still carries the old marker means the old session', () => {
  assert.equal(sessionOutcome({ at: 7, result: 'ok' }, { at: 7, result: 'ok' }), 'wait')
  assert.equal(sessionOutcome({ at: 7, result: '' }, { at: 0, result: '' }), 'wait')
  assert.equal(sessionOutcome({ at: 0, result: '' }, undefined), 'wait')
})

test('a new marker carries the outcome of the session that just ended', () => {
  assert.equal(sessionOutcome({ at: 7, result: 'ok' }, { at: 8, result: 'ok' }), 'ok')
  assert.equal(sessionOutcome({ at: 7, result: 'ok' }, { at: 8, result: 'cancel' }), 'cancel')
  assert.equal(sessionOutcome({ at: 7, result: 'ok' }, { at: 8, result: 'error' }), 'error')
  assert.equal(sessionOutcome({ at: 7, result: 'ok' }, { at: 8, result: '' }), 'wait')
})

test('a finished capture hands the picture over', async () => {
  const clock = fakeClock()
  const { fetchState, fetchLast } = plugin([
    { at: 1, result: '' },
    { at: 2, result: 'ok' },
  ])
  const staged = []
  const result = await awaitCapture({ at: 0, result: '' }, {
    fetchState, fetchLast, stage: data => staged.push(data), sleep: clock.sleep, now: clock.now,
  })
  assert.deepEqual(result, { outcome: 'ok' })
  assert.deepEqual(staged, ['PNG'])
})

test('a cancelled capture ends the wait at once and stages nothing', async () => {
  const clock = fakeClock()
  const { fetchState, fetchLast } = plugin([
    { at: 1, result: '' },
    { at: 2, result: 'cancel' },
    { at: 2, result: 'cancel' },
  ])
  const staged = []
  const result = await awaitCapture({ at: 0, result: '' }, {
    fetchState, fetchLast, stage: data => staged.push(data), sleep: clock.sleep, now: clock.now,
  })
  assert.deepEqual(result, { outcome: 'cancel' })
  assert.deepEqual(staged, [])
})

test('a failed capture reports what the plugin said', async () => {
  const clock = fakeClock()
  const { fetchState, fetchLast } = plugin([
    { at: 1, result: '' },
    { at: 2, result: 'error', error: 'the overlay crashed' },
  ])
  await assert.rejects(
    awaitCapture({ at: 0, result: '' }, { fetchState, fetchLast, stage: () => {}, sleep: clock.sleep, now: clock.now }),
    /the overlay crashed/,
  )
})

test('a second capture after a finished one is read as its own session', async () => {
  const clock = fakeClock()
  const { fetchState, fetchLast } = plugin([
    { at: 11, result: 'ok' },
    { at: 11, result: 'ok' },
    { at: 12, result: 'ok' },
  ])
  const staged = []
  const result = await awaitCapture({ at: 11, result: 'ok' }, {
    fetchState, fetchLast, stage: data => staged.push(data), sleep: clock.sleep, now: clock.now,
  })
  assert.deepEqual(result, { outcome: 'ok' })
  assert.deepEqual(staged, ['PNG'])
})

test('a session that never ends gives up instead of waiting for the timeout', async () => {
  const clock = fakeClock()
  const { fetchState, fetchLast } = plugin([{ at: 1, result: '' }])
  await assert.rejects(
    awaitCapture({ at: 0, result: '' }, {
      fetchState, fetchLast, stage: () => {}, sleep: clock.sleep, now: clock.now, timeoutMs: 30_000,
    }),
    /timed out/,
  )
})

test('a plugin that stops answering ends the wait with a clear error', async () => {
  const clock = fakeClock()
  let polls = 0
  const result = await awaitCapture({ at: 0, result: '' }, {
    fetchState: async () => { polls += 1; throw new Error('network down') },
    fetchLast: async () => ({}),
    stage: () => {},
    sleep: clock.sleep,
    now: clock.now,
  }).then(value => ({ value }), error => ({ error }))
  assert.match(result.error?.message ?? '', /did not answer/)
  assert.equal(polls, MAX_UNANSWERED_POLLS)
})
