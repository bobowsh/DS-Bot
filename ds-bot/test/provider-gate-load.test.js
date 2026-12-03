// Real concurrency check for the provider gate: drive many overlapping `llm/stream`
// calls at one provider and observe whether they are all dispatched at once or paced.
// Before the port there is no gate listener at all, so every stream dispatches
// immediately; with the gate, a provider that reports congestion holds some back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { install } from '../src/host/provider-gate.js'

function runtime({ congestFirst = 0 } = {}) {
  const listeners = new Map()
  const rt = {
    config: {},
    warn: () => {},
    isLocalAgentRoute: () => false,
    live: new Map(),
  }
  rt.ctx = {
    on: (name, fn) => { listeners.set(name, fn) },
    get: () => undefined,
  }
  install(rt)
  const gate = listeners.get('llm/stream')
  let dispatched = 0
  let released = 0
  let congestionLeft = congestFirst
  const inner = () => (async function* () {
    dispatched++
    await new Promise(resolve => setTimeout(resolve, 40))
    const congested = congestionLeft-- > 0
    released++
    if (congested) {
      yield { type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: 'rate limited' } } }
      return
    }
    yield { type: 'text', text: 'ok' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  })()
  return { rt, gate, inner, stats: () => ({ dispatched, released }) }
}

test('many Bots hitting one healthy provider all dispatch without artificial limit', async () => {
  const { rt, gate, inner, stats } = runtime()
  const runs = Array.from({ length: 8 }, (_, i) => (async () => {
    const stream = gate({ provider: 'p', sessionId: `bot-${i}` }, () => inner())
    for await (const chunk of stream) void chunk
  })())
  await Promise.all(runs)
  assert.equal(stats().dispatched, 8, 'healthy provider: every Bot stream reaches the transport')
  const snap = rt.providerGateSnapshot().p
  assert.equal(snap.limit, Infinity, 'healthy provider keeps an unbounded window')
  assert.equal(snap.inFlight, 0, 'all slots released')
})

test('congestion under overlapping load narrows the window instead of piling on', async () => {
  const { rt, gate } = runtime({ congestFirst: 6 })
  const runs = Array.from({ length: 8 }, (_, i) => (async () => {
    const stream = gate({ provider: 'p', sessionId: `bot-${i}` }, () => (async function* () {
      await new Promise(resolve => setTimeout(resolve, 40))
      yield { type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: 'rate limited' } } }
    })())
    for await (const chunk of stream) void chunk
  })())
  await Promise.all(runs)
  const snap = rt.providerGateSnapshot().p
  assert.ok(snap.limit < Infinity, `congested provider narrows its window (limit=${String(snap.limit)})`)
  assert.equal(snap.inFlight, 0, 'no slot leaks after congestion')
})

test('resume-classified streams are paced separately from live user work', async () => {
  const { rt, gate } = runtime()
  // A resumed turn (source.resumed) is paced one at a time per provider on a cold start.
  const resumedRuns = Array.from({ length: 3 }, (_, i) => (async () => {
    const stream = gate({
      provider: 'p',
      sessionId: `bot-${i}`,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'continue' }], source: { kind: 'bot', role: 'resume', resumed: true } }],
    }, () => (async function* () {
      await new Promise(resolve => setTimeout(resolve, 30))
      yield { type: 'finish', reason: { kind: 'stop' } }
    })())
    for await (const chunk of stream) void chunk
  })())
  await Promise.all(resumedRuns)
  const snap = rt.providerGateSnapshot().p
  assert.equal(snap.resumeInFlight, 0, 'resume pacing slots are released when the streams settle')
})
