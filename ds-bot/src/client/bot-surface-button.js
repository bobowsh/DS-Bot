// The way back from the classic DSH web interface to DS Bot's own frontend.
//
// The classic interface is served under /classic/ on the same origin, in the same
// window: the whole page is DSH's web frontend, and this plugin's sidebar is the
// Bot part of it. The button sits in the sidebar's foot, next to the account and
// plugins buttons, and asks the shell to load the Bot frontend back.
//
// It only appears where the shell's bridge is there, which is the desktop app's
// classic page: in a plain browser there is nothing to switch back to.

import { createElement as h } from 'react'
import { t } from './i18n.js'

/**
 * The button, or nothing where there is no desktop shell to switch back to.
 * @returns {import('react').ReactElement | null}
 */
export function BotSurfaceButton() {
  const bridge = globalThis.dsBotApp?.switchSurface
  if (typeof bridge !== 'function') return null
  const label = t('Back to DS Bot interface')
  return h('button', {
    type: 'button',
    className: 'bt-account bt-surface-return',
    'aria-label': label,
    title: label,
    onClick: () => { void bridge('bot') },
  }, h(BotMarkIcon))
}

/** The DS Bot mark, drawn inline so the button needs no icon font. */
function BotMarkIcon() {
  return h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': 'true' },
    h('circle', { cx: 9, cy: 9, r: 6.5, stroke: 'currentColor', 'stroke-width': 1.5 }),
    h('path', { d: 'M6.2 10.6c1.6 1.5 4 1.5 5.6 0', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' }),
    h('circle', { cx: 6.9, cy: 8.1, r: 1, fill: 'currentColor' }),
    h('circle', { cx: 11.1, cy: 8.1, r: 1, fill: 'currentColor' }))
}
