// Provider-gate behaviour without the upstream coordination layer: a healthy provider runs
// unbounded, and a provider that reports congestion under overlapping streams narrows its
// concurrency window. The upstream concurrency suite drives this through coordination-db,
// which this tree does not carry, so the gate's own contract is exercised directly.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { install } from '../src/host/provider-gate.js'

function runtime() {
  const listeners = new Map()
  const rt = {
    config: {},
    warn: () => {},
    isLocalAgentRoute: () => false,
    on: (name, fn) => { listeners.set(name, fn) },
    get: name => (name === 'llm' ? undefined : undefined),
    live: new Map(),
  }
  rt.ctx = {
    on: (name, fn) => { listeners.set(name, fn) },
    get: () => undefined,
  }
  install(rt)
  return { rt, gate: listeners.get('llm/stream') }
}

const chunk = type => ({ type })

const okStream = () => (async function* () {
  yield chunk('text')
  yield { type: 'finish', reason: { kind: 'stop' } }
})()

const congestedStream = () => (async function* () {
  yield { type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: 'rate limited' } } }
})()

async function run(gate, options, makeInner) {
  const stream = gate(options, () => makeInner())
  const out = []
  for await (const item of stream) out.push(item)
  return out
}

test('a healthy provider runs unbounded', async () => {
  const { rt, gate } = runtime()
  await run(gate, { provider: 'p', sessionId: 's1' }, okStream)
  const snap = rt.providerGateSnapshot()
  assert.equal(snap.p.limit, Infinity, 'limit stays unbounded while the provider is healthy')
  assert.equal(snap.p.inFlight, 0, 'the slot is released after the stream settles')
})

test('overlapping congestion narrows the window, and it recovers after success', async () => {
  const { rt, gate } = runtime()
  // Two overlapping streams that both report congestion: the gate must tighten.
  const a = run(gate, { provider: 'p', sessionId: 's1' }, congestedStream)
  const b = run(gate, { provider: 'p', sessionId: 's2' }, congestedStream)
  await Promise.all([a, b])
  const narrowed = rt.providerGateSnapshot().p.limit
  assert.ok(narrowed < Infinity, `limit tightens after congestion (got ${String(narrowed)})`)
  // A run of successes widens it again rather than latching at the floor forever.
  for (let i = 0; i < 12; i++) await run(gate, { provider: 'p', sessionId: `s-ok-${i}` }, okStream)
  assert.ok(rt.providerGateSnapshot().p.limit > narrowed, 'limit widens again after successes')
})

test('a local-agent route bypasses the gate entirely', async () => {
  const { gate, rt } = (() => {
    const listeners = new Map()
    const runtime = {
      config: {}, warn: () => {}, isLocalAgentRoute: provider => provider === 'acp',
      on: (name, fn) => listeners.set(name, fn), live: new Map(),
    }
    runtime.ctx = { on: (name, fn) => listeners.set(name, fn), get: () => undefined }
    install(runtime)
    return { rt: runtime, gate: listeners.get('llm/stream') }
  })()
  await run(gate, { provider: 'acp', sessionId: 's1' }, okStream)
  assert.deepEqual(rt.providerGateSnapshot(), {}, 'an unmanaged route never enters the gate')
})
