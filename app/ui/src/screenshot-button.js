// The screenshot button beside the composer's voice button.
//
// It drives the dsh-screenshot plugin over the plugin's own HTTP routes
// (`/shot/api/capture`, `/shot/api/state`, `/shot/api/last`), so the plugin itself
// stays untouched: the plugin's own client half registers into the DSH
// `conversation.input.right` slot, and the desktop frontend has no such slot.
// Left click keeps the app visible, right click hides it while the overlay is up.
//
// The captured PNG arrives base64 encoded and is staged into the chat as an
// image, the same way a pasted image is.

import { createElement as h, useCallback, useEffect, useRef, useState } from 'react'
import { call } from '../../../ds-bot/src/client/api.js'
import { t } from '../../../ds-bot/src/client/i18n.js'

/** How long the capture may take before the button gives up waiting. */
const CAPTURE_TIMEOUT_MS = 120_000
/** How often the session state is asked while the overlay is up. */
const POLL_MS = 400

/**
 * Ask the plugin for the current session state.
 * @returns {Promise<{at: number, result: string, error?: string}>}
 */
async function readState() {
  const response = await fetch('/shot/api/state', { cache: 'no-store' })
  if (!response.ok) return { at: 0, result: '' }
  return response.json().catch(() => ({ at: 0, result: '' }))
}

/**
 * Ask the plugin to start a capture.
 * @param {boolean} hide - hide the app while the overlay is up
 * @returns {Promise<{ok?: boolean, error?: string}>}
 */
async function startCapture(hide) {
  const response = await fetch('/shot/api/capture', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ hide }),
  })
  if (!response.ok) return { error: `screenshot request failed (${response.status})` }
  return response.json().catch(() => ({}))
}

/**
 * The captured PNG, base64 encoded.
 * @returns {Promise<{data?: string, error?: string}>}
 */
async function readLast() {
  const response = await fetch('/shot/api/last', { cache: 'no-store' })
  if (!response.ok) return { error: `screenshot read failed (${response.status})` }
  return response.json().catch(() => ({}))
}

/**
 * Wait for the capture session to end and stage the picture.
 * @param {number} before - the session marker from before the capture started
 * @param {(data: string) => Promise<void> | void} stage - receives the base64 PNG
 * @returns {Promise<void>}
 */
async function awaitCapture(before, stage) {
  const deadline = Date.now() + CAPTURE_TIMEOUT_MS
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, POLL_MS))
    const state = await readState()
    if (!state?.at || state.at === before) continue
    if (state.result === 'error') throw new Error(state.error || t('The screenshot failed'))
    if (state.result !== 'ok') continue
    const shot = await readLast()
    if (shot?.error) throw new Error(shot.error)
    if (!shot?.data) throw new Error(t('The screenshot failed'))
    await stage(shot.data)
    return
  }
  throw new Error(t('The screenshot timed out'))
}

/**
 * The screenshot button.
 * @param {{ onImage: (data: string) => Promise<void> | void }} props
 */
export function ScreenshotButton({ onImage }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const capture = useCallback(async (hide) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const before = (await readState()).at
      const started = await startCapture(hide)
      if (started?.error) throw new Error(started.error)
      await awaitCapture(before, onImage)
    } catch (failure) {
      if (alive.current) setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      if (alive.current) setBusy(false)
    }
  }, [busy, onImage])

  // A host without a fetch cannot reach the plugin's routes; the button stays away.
  if (typeof fetch !== 'function') return null

  return h('button', {
    type: 'button',
    className: 'dsb-shot-btn' + (busy ? ' is-busy' : ''),
    disabled: busy,
    'data-dsh-shot': '1',
    'aria-label': t('Screenshot'),
    title: error || t('Screenshot'),
    onClick: (event) => { event.preventDefault(); void capture(false) },
    onContextMenu: (event) => { event.preventDefault(); void capture(true) },
  }, h(ScissorsIcon))
}

/** The scissors mark, drawn inline so the button needs no icon font. */
function ScissorsIcon() {
  return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('circle', { cx: 4, cy: 12.5, r: 2.2, stroke: 'currentColor', 'stroke-width': 1.5 }),
    h('circle', { cx: 4, cy: 3.5, r: 2.2, stroke: 'currentColor', 'stroke-width': 1.5 }),
    h('path', { d: 'M5.8 4.8L13 12M5.8 11.2L13 4', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round' }))
}
