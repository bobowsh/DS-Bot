// The native execution process of a Bot turn or a group round.
//
// DSH 0.2.2-rc.5 publishes its Assistant step and its turn summary as public
// `conversation.chat.node` slot entries, so those two draw through the Slot
// registry with the host's own locale and injected sources. It keeps its tool
// rows inside the transcript and publishes no slot entry for them, so a tool
// call draws through the team's own row (process-tool.js).
//
// Nothing here imports a private DSH file or copies a host component.
import { createElement as h, useMemo, useState, useSyncExternalStore } from 'react'
import { t } from './i18n.js'
import { ProcessTool } from './process-tool.js'

const hookName = name => `use${name[0].toUpperCase()}${name.slice(1)}`
const selectSource = source => (select = value => value) => select(useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot))
function useDisclosure() {
  const [expanded, setExpanded] = useState(false)
  return { expanded, setExpanded, toggle: () => setExpanded(value => !value) }
}
export function sourceProps(face = {}) {
  const props = { ...face }
  delete props.hooks
  delete props.keyedHooks
  for (const [name, source] of Object.entries(face.hooks ?? {})) if (source) props[hookName(name)] = selectSource(source)
  for (const [name, family] of Object.entries(face.keyedHooks ?? {})) props[hookName(name)] = (key, select) => selectSource(family(key))(select)
  return props
}

export function nativeProcess(ctx) {
  const entryOf = (slot, key) => {
    const entries = ctx.slots.entries(slot).filter(entry => entry.options.key === key && (entry.options.priority ?? 0) >= 0)
    return entries.find(entry => entry.registrant !== 'ds-bot') ?? entries[0]
  }
  const faceOf = (entry, sessionId) => ({ ...sourceProps(entry.inject?.(sessionId)), t: ctx.get('locale').bind(entry.locale) })
  const renderAtomic = (sessionId, base) => (slot, owner, options = {}) => {
    const entry = entryOf(slot, options.entryKey)
    if (!entry) return options.fallback ?? null
    return h(entry.component, {
      ...base, ...owner, ...faceOf(entry, sessionId),
      useToolCallArgumentsPartial: () => owner.block?.argsRaw ?? '',
      renderSlot: renderAtomic(sessionId, base),
    })
  }
  function NativeView({ kind, owner }) {
    const entry = entryOf('conversation.chat.node', kind)
    if (!entry) throw new Error(`DSH native process renderer is unavailable: ${kind}`)
    return h(entry.component, { ...owner, ...faceOf(entry, owner.sessionId), renderSlot: renderAtomic(owner.sessionId, owner) })
  }
  function BoundView({ kind, sessionId, owner, source }) {
    const binding = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot)
    const base = useMemo(() => {
      const chat = ctx.slots.entries('conversation.view').find(entry => entry.options.id === 'chat')
      return { ...sourceProps({ ...binding.props, hooks: binding.hooks, keyedHooks: binding.keyedHooks }), ...sourceProps(chat?.inject?.(sessionId)), useDisclosure, useTurnData: () => undefined }
    }, [binding, sessionId])
    return h(NativeView, { kind, owner: { ...base, ...owner, sessionId } })
  }
  // The chat source of one Session, the way the rest of the team reads it: the
  // host's public binding, not a private file and not a copy of its component.
  const chatSource = sessionId => {
    const binding = ctx.sessions.binding(sessionId)
    if (binding === undefined) return null
    return ctx.uiConversation.binding(binding).target('chat')
  }
  const render = (kind, owner) => {
    if (owner.nativeOwner) return h(NativeView, { kind, owner: { ...owner.nativeOwner, ...owner } })
    const source = chatSource(owner.sessionId)
    if (source === null) return null
    return h(BoundView, { kind, sessionId: owner.sessionId, owner, source })
  }
  return {
    // A tool call: the host keeps its tool rows inside the transcript, so the team
    // draws the call, its arguments and its result itself. The transcript block keeps
    // the arguments on its inner `call` (text.js toolArgs reads them the same way).
    tool: (call, owner, fold = {}) => h(ProcessTool, {
      call: { name: call?.name ?? call?.call?.name, callId: call?.callId, argsRaw: call?.argsRaw ?? call?.call?.argsRaw ?? call?.arguments ?? '' },
      result: call?.result ?? (call?.content ?? []).map(block => block.text ?? '').join('\n'),
      failed: call?.isError === true,
      running: fold.running,
      viewKey: fold.viewKey ?? (owner?.sessionId && call?.callId ? `${owner.sessionId}:tool:${call.callId}` : undefined),
      ...owner,
    }),
    reasoning: (text, running, owner) => render('assistant-step', {
      ...owner, groupPart: 'reasoning', turnProcess: undefined,
      node: { location: { kind: 'turn' }, data: { blocks: [{ kind: 'reasoning', text }], status: running ? 'running' : 'settled' } },
      useTurnData: () => undefined,
    }),
    turn: owner => render('turn-process', owner),
  }
}

export { t }
