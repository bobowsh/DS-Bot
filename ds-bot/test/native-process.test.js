import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: ['src/client/native-process.js'],
  bundle: true,
  format: 'cjs',
  external: ['react'],
  write: false,
})
const h = (type, props) => ({ type, props })
const module = { exports: {} }
runInNewContext(outputFiles[0].text, { module, exports: module.exports, require: () => ({
  createElement: h, useEffect: () => {}, useMemo: make => make(), useState: initial => [initial, () => {}],
  useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
}) })
const { nativeProcess, sourceProps } = module.exports
const source = value => ({ getSnapshot: () => value, subscribe: () => () => {} })
const nativeAssistant = () => {}
const nativeTurn = () => {}
const nativeEntry = (key, component, inject) => ({ options: { key }, component, inject, locale: 'native' })
// DSH 0.2.2-rc.5 publishes the Assistant step and the turn summary as slot entries;
// it keeps its tool rows inside the transcript and publishes none for them.
const ctx = {
  slots: { entries: () => [nativeEntry('assistant-step', nativeAssistant), nativeEntry('turn-process', nativeTurn)] },
  get: name => name === 'locale' ? { bind: namespace => key => `${namespace}:${key}` } : undefined,
}
const render = element => element.type(element.props)

test('the tool row draws the call, its arguments and its result', () => {
  const call = { callId: 'read-1', phase: 'start', name: 'read', argsRaw: '{"file_path":"README.md"}', result: 'file body', subCalls: [] }
  const tree = nativeProcess(ctx).tool(call, { sessionId: 's' })
  assert.equal(tree.props.call.name, 'read')
  assert.equal(tree.props.call.argsRaw, '{"file_path":"README.md"}')
  assert.equal(tree.props.result, 'file body')
  assert.equal(tree.props.failed, false)
})

test('a failed tool call is marked as failed', () => {
  const tree = nativeProcess(ctx).tool({ name: 'read', argsRaw: '{}', isError: true }, { sessionId: 's' })
  assert.equal(tree.props.failed, true)
})

test('reasoning and completed-turn controls are native components; reasoning carries no answer text', () => {
  const process = nativeProcess(ctx)
  const owner = { sessionId: 's', nativeOwner: {} }
  const reasoning = render(process.reasoning('Returned reasoning', true, owner))
  assert.equal(reasoning.type, nativeAssistant)
  assert.equal(reasoning.props.groupPart, 'reasoning')
  assert.equal(reasoning.props.node.data.blocks.length, 1)
  assert.equal(reasoning.props.node.data.blocks[0].kind, 'reasoning')
  const turnProcess = { setOpen: () => {} }
  assert.equal(render(process.turn({ ...owner, turnProcess })).type, nativeTurn)
})

test('public standard-source selectors retain injected values and keyed subscriptions', () => {
  const props = sourceProps({ sessionId: 's', hooks: { session: source({ hasMore: true }) }, keyedHooks: { item: key => source({ key }) } })
  assert.equal(props.sessionId, 's')
  assert.equal(props.useSession(state => state.hasMore), true)
  assert.equal(props.useItem('t1', state => state.key), 't1')
})
