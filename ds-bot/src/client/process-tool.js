// One tool call of an execution process, drawn by the team. DSH 0.2.2-rc.5 keeps its
// own tool rows inside the transcript (it publishes no slot entry for them), so the
// process view draws the call itself: its name, the arguments it was given, and the
// result or the failure it ended with.
import { createElement as h } from 'react'
import { t } from './i18n.js'

const short = (text, limit = 600) => {
  const value = String(text ?? '')
  return value.length > limit ? `${value.slice(0, limit)}…` : value
}

export function ProcessTool({ call, result, failed }) {
  const name = call?.name ?? t('Tool call')
  const args = call?.argsRaw ?? ''
  const body = result ?? ''
  return h('div', { className: 'bt-process-tool', 'data-failed': failed ? '' : undefined },
    h('div', { className: 'bt-process-tool-head' },
      h('strong', null, name),
      args ? h('code', { className: 'bt-process-tool-args' }, short(args, 240)) : null),
    body ? h('pre', { className: 'bt-process-tool-result' }, short(body)) : null)
}
