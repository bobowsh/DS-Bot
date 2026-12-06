// The branch chip above the Bot composer: the git branch of the workspace this chat runs
// in, at the top-right corner of the input card.
//
// It is read-only. A branch that cannot be read (not a git tree, a detached head, a
// workspace the roster has no path for) shows nothing at all rather than an empty chip:
// a chip that says "no branch" is noise in every chat that is not a checkout.

import { createElement as h, useEffect, useRef, useState } from 'react'
import { call } from './api.js'
import { t } from './i18n.js'

/** How long one answer stays good for. A branch changes from a terminal, not from the app. */
const REFRESH_MS = 15_000

/**
 * The branch a session works on.
 * @param {string | undefined} sessionId - the session whose folder is asked about
 * @returns {string | undefined}
 */
function useBranch(sessionId) {
  const [branch, setBranch] = useState(undefined)
  const latest = useRef(undefined)
  useEffect(() => {
    latest.current = sessionId
    if (sessionId === undefined || sessionId === '') { setBranch(undefined); return undefined }
    let alive = true
    let timer
    const read = async () => {
      const next = await call('branch', { sessionId }).then(value => value?.branch).catch(() => undefined)
      // A slow answer for the session we have since left must not overwrite the new one.
      if (alive && latest.current === sessionId) setBranch(next)
    }
    void read()
    // The branch can change in a terminal beside the app, and the window coming back into
    // focus is exactly when the user would expect the chip to be right again.
    const onFocus = () => { void read() }
    window.addEventListener('focus', onFocus)
    // A self-rescheduling timeout rather than an interval: the poll stops with the
    // effect, and the test sandboxes that render this chip do not carry an interval.
    const tick = () => {
      timer = setTimeout(() => {
        if (!alive) return
        void read()
        tick()
      }, REFRESH_MS)
    }
    tick()
    return () => {
      alive = false
      clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [sessionId])
  return branch
}

/**
 * The chip itself. The host draws the composer card; this sits in its trailing area, so
 * the styling lives here rather than in a slot the host owns.
 *
 * The host resolves which folder a session works in — a group's folder, a member's pick inside
 * it, the Bot's own folder, or the team workspace. Asking for a session id rather than reading
 * `bot.workDir` is what makes the chip appear for the Bots that have no folder of their own,
 * which is most of them.
 */
export function BranchChip({ sessionId }) {
  const branch = useBranch(sessionId)
  if (branch === undefined) return null
  return h('div', {
    className: 'bt-branch-chip',
    title: `${t('Workspace branch')}: ${branch}`,
  },
  h('span', { className: 'bt-branch-chip-icon', 'aria-hidden': 'true' }, branchGlyph()),
  h('span', { className: 'bt-branch-chip-name' }, branch))
}

/** A small branch mark, drawn inline so the chip needs no icon font. */
function branchGlyph() {
  return h('svg', { width: 10, height: 10, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', {
      d: 'M5 4.5v7M11 4.5v2a2 2 0 0 1-2 2H7a2 2 0 0 0-2 2',
      stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round',
    }),
    h('circle', { cx: 5, cy: 3.2, r: 1.7, stroke: 'currentColor', 'stroke-width': 1.6 }),
    h('circle', { cx: 5, cy: 12.8, r: 1.7, stroke: 'currentColor', 'stroke-width': 1.6 }),
    h('circle', { cx: 11, cy: 3.2, r: 1.7, stroke: 'currentColor', 'stroke-width': 1.6 }))
}

// The chip sits at the composer card's top-right corner, out of the trailing buttons' way:
// absolutely positioned inside the card, so it never pushes the send button around.
export const BRANCH_CSS = `
.dsb-composer{position:relative!important}
.bt-branch-chip{
  position:absolute!important;
  top:4px!important;
  /* Clear of the card's trailing buttons: the buttons and their gap are the space on the
     right of the row, so the chip keeps a distance from the nearest one. */
  right:92px!important;
  display:inline-flex!important;
  align-items:center!important;
  gap:4px!important;
  box-sizing:border-box!important;
  max-width:min(220px,32%)!important;
  padding:1px 7px 1px 6px!important;
  border:1px solid var(--bt-line,currentColor)!important;
  border-radius:999px!important;
  background:var(--bt-card)!important;
  color:var(--bt-ink-2,currentColor)!important;
  font:500 10px/1.5 var(--bt-font,inherit)!important;
  letter-spacing:.01em!important;
  opacity:.72!important;
  pointer-events:none!important;
  user-select:none!important;
  z-index:2!important;
}
.bt-branch-chip-icon{display:inline-flex!important;flex:none!important;opacity:.7!important}
.bt-branch-chip-name{
  overflow:hidden!important;
  text-overflow:ellipsis!important;
  white-space:nowrap!important;
  /* Ellipsis at the END, keeping the start. Branch names carry their meaning up front
     (feat/, fix/, release/): an RTL ellipsis would show the tail instead. */
  direction:ltr!important;
  text-align:left!important;
}
`
