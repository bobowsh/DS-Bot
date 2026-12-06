// The way back from the classic DSH web interface.
//
// The classic interface is the DSH web frontend served under /classic/ in the same
// window; this plugin's sidebar is the Bot part of that page. The button in the
// sidebar's foot asks the shell to load DS Bot's own frontend back. It only shows
// where the shell's bridge is there, which is the desktop app's classic page.

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { BotSurfaceButton } from '../src/client/bot-surface-button.js'

test('the way-back button stays out where there is no shell to switch back to', () => {
  const prev = globalThis.dsBotApp
  delete globalThis.dsBotApp
  try {
    assert.equal(BotSurfaceButton(), null)
  } finally {
    if (prev !== undefined) globalThis.dsBotApp = prev
  }
})

test('the way-back button asks the shell for the Bot frontend', () => {
  const prev = globalThis.dsBotApp
  const calls = []
  globalThis.dsBotApp = { switchSurface: (surface) => { calls.push(surface); return Promise.resolve() } }
  try {
    const button = BotSurfaceButton()
    assert.ok(button, 'the button is there where the shell bridge is')
    assert.equal(button.type, 'button')
    assert.equal(button.props['aria-label'], 'Back to DS Bot interface')
    assert.equal(button.props.title, 'Back to DS Bot interface')
    button.props.onClick()
    assert.deepEqual(calls, ['bot'])
  } finally {
    if (prev === undefined) delete globalThis.dsBotApp
    else globalThis.dsBotApp = prev
  }
})
