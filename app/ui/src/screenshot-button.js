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
//
// How the session ends is the plugin's own client's protocol, kept in
// ./screenshot-session.js: a session that ends as "cancel" ends the wait at once, and
// the wait ends on the first state that belongs to the new session. Polling past a
// cancelled session is what left the button spinning and swallowed the next click.

import { createElement as h, useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../../../ds-bot/src/client/i18n.js'
import { awaitCapture, REQUEST_TIMEOUT_MS } from './screenshot-session.js'

/**
 * Ask the plugin for the current session state.
 * @returns {Promise<{at: number, result: string, error?: string}>}
 */
async function readState() {
  const response = await fetch('/shot/api/state', { cache: 'no-store', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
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
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) return { error: `screenshot request failed (${response.status})` }
  return response.json().catch(() => ({}))
}

/**
 * The captured PNG, base64 encoded.
 * @returns {Promise<{data?: string, error?: string}>}
 */
async function readLast() {
  const response = await fetch('/shot/api/last', { cache: 'no-store', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (!response.ok) return { error: `screenshot read failed (${response.status})` }
  return response.json().catch(() => ({}))
}

/**
 * The screenshot button.
 * @param {{ onImage: (data: string) => Promise<void> | void }} props
 */
export function ScreenshotButton({ onImage }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const capture = useCallback(async (hide) => {
    if (busy) return
    setBusy(true)
    setError('')
    setNote('')
    try {
      const before = await readState()
      const started = await startCapture(hide)
      if (started?.error) throw new Error(started.error)
      const result = await awaitCapture(before, {
        fetchState: readState,
        fetchLast: readLast,
        stage: onImage,
        messages: {
          failed: t('The screenshot failed'),
          timedOut: t('The screenshot timed out'),
          noAnswer: t('The screenshot plugin did not answer'),
        },
      })
      // A cancelled overlay is not a failure: it says so and frees the button at once.
      if (result.outcome === 'cancel' && alive.current) setNote(t('The screenshot was cancelled'))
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
    title: error || note || t('Screenshot'),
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
