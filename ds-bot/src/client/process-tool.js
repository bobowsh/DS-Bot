// One tool call of an execution process, drawn by the team. DSH 0.2.2-rc.5 keeps its
// own tool rows inside the transcript (it publishes no slot entry for them), so the
// process view draws the call itself. The row folds like the thinking row (cells.js
// bt-think): collapsed it shows the name, an argument excerpt and the status; expanded
// it shows the full arguments and the whole result (or error) in a scrollable block.
// Whether a row is open is remembered per call id, so a reload keeps the reader's fold.
import { createElement as h, useState } from 'react'
import { t } from './i18n.js'
import { lruGet, lruSet } from './memo.js'

const MAX_TOOL_VIEWS = 200
const toolViews = new Map()
const STORE_KEY = 'bt-tool-views'

// A reload throws the module away, so the folds a reader made would be lost with it.
// sessionStorage keeps them for the tab (and survives a reload) without outliving it.
const storage = () => {
  try { return globalThis.sessionStorage ?? null } catch { return null }
}
const loadViews = () => {
  const store = storage()
  if (store === null) return
  try {
    const saved = JSON.parse(store.getItem(STORE_KEY) ?? '[]')
    if (Array.isArray(saved)) for (const [key, value] of saved) toolViews.set(key, value)
  } catch {}
}
const saveViews = () => {
  const store = storage()
  if (store === null) return
  try { store.setItem(STORE_KEY, JSON.stringify([...toolViews].slice(-MAX_TOOL_VIEWS))) } catch {}
}
loadViews()

// The collapsed summary needs a one-line argument excerpt; the full text stays in the
// expanded body, so nothing is lost by the excerpt.
const summaryText = (text, limit = 120) => {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim()
  return value.length > limit ? `${value.slice(0, limit)}…` : value
}

const StatusMark = ({ running, failed }) => h('span', {
  className: 'bt-tool-mark',
  'data-running': running ? '' : undefined,
  'data-failed': failed ? '' : undefined,
  'aria-hidden': true,
})

export function ProcessTool({ call, result, failed, running, viewKey }) {
  const name = call?.name ?? t('Tool call')
  const args = call?.argsRaw ?? ''
  const body = result ?? ''
  const key = viewKey ?? call?.callId
  const [open, setOpen] = useState(() => (key !== undefined ? lruGet(toolViews, key)?.open : undefined) ?? false)
  const remember = next => {
    if (key === undefined) return
    lruSet(toolViews, key, { open: next }, MAX_TOOL_VIEWS)
    saveViews()
  }
  const toggle = event => { remember(event.currentTarget.open); setOpen(event.currentTarget.open) }
  return h('details', { className: 'bt-process-tool', open, onToggle: toggle, 'data-failed': failed ? '' : undefined, 'data-running': running ? '' : undefined },
    h('summary', null,
      h(StatusMark, { running, failed }),
      h('strong', { className: 'bt-process-tool-name' }, name),
      args ? h('code', { className: 'bt-process-tool-args' }, summaryText(args)) : null),
    h('div', { className: 'bt-process-tool-body' },
      args ? h('pre', { className: 'bt-process-tool-full' }, String(args)) : null,
      body ? h('pre', { className: 'bt-process-tool-result' }, String(body)) : null,
      failed && !body ? h('pre', { className: 'bt-process-tool-result' }, t('Failed')) : null))
}
