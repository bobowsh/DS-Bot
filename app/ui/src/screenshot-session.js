// The screenshot session, as the plugin reports it.
//
// The plugin's own client (dsh-screenshot 2.1.4, lib/client.js pollSession) is the
// reference for this protocol. `/shot/api/state` answers `{at, result}`: `at` is the
// native side's session marker (SnipTool.cs WriteState writes DateTime.UtcNow.Ticks, so
// it changes with every session) and `result` is ok / cancel / error.
//
// Two rules the desktop button needs, both spelled out by the plugin's own client:
//   - a session that ends as "cancel" ends the wait: it is not an error, and it is not
//     a reason to keep polling. Polling on it is what left the button spinning.
//   - the wait ends on the first state that belongs to the new session, whatever its
//     outcome is.
//
// The module holds no DOM and no React: the button passes its fetchers in, so the state
// machine can be exercised on its own.

/** How long the whole session may take before the button gives up. */
export const SESSION_TIMEOUT_MS = 120_000
/** The first pause between two polls. */
export const POLL_MIN_MS = 400
/** The longest pause between two polls; the polls back off towards it. */
export const POLL_MAX_MS = 2000
/** How long one request to the plugin may take before it counts as unanswered. */
export const REQUEST_TIMEOUT_MS = 8000
/** How many consecutive unanswered polls end the wait instead of waiting for the timeout. */
export const MAX_UNANSWERED_POLLS = 10

const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * How the plugin's current state reads against the snapshot taken before the capture.
 * @param {{at?: number, result?: string}} before - the state before the capture started
 * @param {{at?: number, result?: string}} state - the state the plugin reports now
 * @returns {'wait'|'ok'|'cancel'|'error'} what the session means right now
 */
export function sessionOutcome(before, state) {
  if (!state || typeof state.at !== 'number' || state.at === 0) return 'wait'
  // The marker is written with every session, so an unchanged one is still the old session.
  if (state.at === (before?.at ?? 0)) return 'wait'
  if (state.result === 'error') return 'error'
  if (state.result === 'cancel') return 'cancel'
  if (state.result === 'ok') return 'ok'
  return 'wait'
}

/**
 * Wait for the capture session to end and hand the picture over.
 * @param {{at?: number, result?: string}} before - the state before the capture started
 * @param {object} options
 * @param {() => Promise<{at?: number, result?: string, error?: string}>} options.fetchState
 * @param {() => Promise<{data?: string, error?: string}>} options.fetchLast
 * @param {(data: string) => Promise<void>|void} options.stage - receives the base64 PNG
 * @param {(ms: number) => Promise<void>} [options.sleep]
 * @param {() => number} [options.now]
 * @param {number} [options.timeoutMs]
 * @param {{failed?: string, timedOut?: string, noAnswer?: string}} [options.messages] - the
 *   wording of the failures; the button passes the translated text
 * @returns {Promise<{outcome: 'ok'|'cancel'}>}
 */
export async function awaitCapture(before, {
  fetchState,
  fetchLast,
  stage,
  sleep = defaultSleep,
  now = Date.now,
  timeoutMs = SESSION_TIMEOUT_MS,
  pollMs = POLL_MIN_MS,
  messages = {},
} = {}) {
  const failed = messages.failed ?? 'The screenshot failed'
  const timedOut = messages.timedOut ?? 'The screenshot timed out'
  const noAnswer = messages.noAnswer ?? 'The screenshot plugin did not answer'
  const deadline = now() + timeoutMs
  let delay = pollMs
  let unanswered = 0
  while (now() < deadline) {
    await sleep(delay)
    delay = Math.min(Math.round(delay * 1.5), POLL_MAX_MS)
    let state
    try {
      state = await fetchState()
    } catch {
      // A request that did not come back is not an answer: count it and keep waiting.
      unanswered += 1
      if (unanswered >= MAX_UNANSWERED_POLLS) throw new Error(noAnswer)
      continue
    }
    unanswered = 0
    const outcome = sessionOutcome(before, state)
    if (outcome === 'wait') continue
    if (outcome === 'error') throw new Error(state.error || failed)
    if (outcome === 'cancel') return { outcome: 'cancel' }
    const shot = await fetchLast()
    if (shot?.error) throw new Error(shot.error)
    if (!shot?.data) throw new Error(failed)
    await stage(shot.data)
    return { outcome: 'ok' }
  }
  throw new Error(timedOut)
}
