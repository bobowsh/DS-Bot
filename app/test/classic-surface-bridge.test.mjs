// The classic interface and DS Bot's own frontend share one window, so the shell's
// bridge has to reach the classic page too: that is how the way back works.
//
// The preload exposes the bridge on the Host's origin, and the classic page sits on
// that same origin under /classic/, so the bridge is there. These tests pin that:
// the classic page gets the bridge, a page of another origin does not, and the
// surface argument is limited to the two surfaces that exist.

import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const PRELOAD_SOURCE = readFileSync(new URL('../src/preload.cjs', import.meta.url), 'utf8')
const ORIGIN = 'http://127.0.0.1:41234'

/**
 * Run the preload as the shell does, with the page at `href`.
 * @param {string} href - the page's address
 * @returns {object | undefined} the exposed bridge, if any
 */
function loadPreload(href) {
  const ipc = new EventEmitter()
  const calls = []
  ipc.invoke = async (channel, ...args) => { calls.push([channel, ...args]); return { ok: true } }
  ipc.send = () => {}
  let exposed
  const fakeElectron = {
    contextBridge: { exposeInMainWorld: (name, api) => { if (name === 'dsBotApp') exposed = api } },
    ipcRenderer: ipc,
  }
  const realRequire = createRequire(import.meta.url)
  const fakeRequire = (id) => (id === 'electron' ? fakeElectron : realRequire(id))
  const prevArgv = process.argv
  const prevLocation = globalThis.location
  const prevDoc = globalThis.document
  const prevWin = globalThis.window
  const prevObserver = globalThis.MutationObserver
  process.argv = [...prevArgv, `--ds-bot-origin=${ORIGIN}`]
  globalThis.location = { origin: ORIGIN, href }
  globalThis.document = { readyState: 'loading', addEventListener: () => {} }
  globalThis.window = { addEventListener: () => {} }
  globalThis.MutationObserver = class { observe() {} disconnect() {} }
  try {
    new Function('require', 'process', PRELOAD_SOURCE)(fakeRequire, process)
  } finally {
    process.argv = prevArgv
    globalThis.location = prevLocation
    globalThis.document = prevDoc
    globalThis.window = prevWin
    globalThis.MutationObserver = prevObserver
  }
  return { exposed, calls }
}

test('the classic page gets the bridge, because it shares the Host origin', () => {
  const { exposed } = loadPreload(`${ORIGIN}/classic/`)
  assert.ok(exposed, 'the bridge is exposed on the classic page')
  assert.equal(typeof exposed.switchSurface, 'function')
})

test('switchSurface asks the shell for one of the two surfaces', async () => {
  const { exposed, calls } = loadPreload(`${ORIGIN}/classic/`)
  await exposed.switchSurface('classic')
  await exposed.switchSurface('bot')
  await exposed.switchSurface('anything else')
  assert.deepEqual(calls.map(([channel, surface]) => [channel, surface]), [
    ['ds-bot:switch-surface', 'classic'],
    ['ds-bot:switch-surface', 'bot'],
    ['ds-bot:switch-surface', 'bot'],
  ])
})

test('a page of another origin gets no bridge', () => {
  const prevArgv = process.argv
  const prevLocation = globalThis.location
  const prevDoc = globalThis.document
  const prevWin = globalThis.window
  let exposed
  const ipc = new EventEmitter()
  ipc.invoke = async () => ({ ok: true })
  ipc.send = () => {}
  const fakeElectron = {
    contextBridge: { exposeInMainWorld: (name, api) => { if (name === 'dsBotApp') exposed = api } },
    ipcRenderer: ipc,
  }
  const realRequire = createRequire(import.meta.url)
  const fakeRequire = (id) => (id === 'electron' ? fakeElectron : realRequire(id))
  process.argv = [...prevArgv, `--ds-bot-origin=${ORIGIN}`]
  globalThis.location = { origin: 'http://elsewhere.test', href: 'http://elsewhere.test/' }
  globalThis.document = { readyState: 'complete', addEventListener: () => {} }
  globalThis.window = { addEventListener: () => {} }
  try {
    new Function('require', 'process', PRELOAD_SOURCE)(fakeRequire, process)
  } finally {
    process.argv = prevArgv
    globalThis.location = prevLocation
    globalThis.document = prevDoc
    globalThis.window = prevWin
  }
  assert.equal(exposed, undefined, 'a foreign origin gets no bridge')
})
