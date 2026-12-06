// The button that turns the whole window into the classic DSH web interface.
//
// The classic interface is the DSH web frontend, served under /classic/ on the
// same origin. It is where the plugin panels of the legacy `dsh.client` plugins
// live, so it is the one surface that shows them. Switching replaces the window's
// page; the tray menu brings the window back.
//
// It sits in the classic agent mode's sidebar footer, next to the return button.

import { createElement as h } from 'react'
import { t } from '../../../ds-bot/src/client/i18n.js'

/**
 * The button.
 * @param {{ wide?: boolean, onSwitch: () => void }} props
 */
export function ClassicInterfaceButton({ wide = false, onSwitch }) {
  const label = t('Classic DSH interface')
  return h('button', {
    type: 'button',
    className: 'dsb-classic-interface',
    'aria-label': label,
    title: label,
    onClick: onSwitch,
  },
  h(ClassicInterfaceIcon),
  wide ? h('span', { className: 'dsb-classic-interface-name' }, label) : null)
}

/** The classic interface mark: a window with the harness band across its top. */
function ClassicInterfaceIcon() {
  return h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': 'true' },
    h('rect', { x: 1.5, y: 2.5, width: 15, height: 13, rx: 2.5, stroke: 'currentColor', 'stroke-width': 1.4 }),
    h('path', { d: 'M1.5 6.5h15', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' }),
    h('path', { d: 'M5 10.5h8', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round', opacity: '.55' }))
}
