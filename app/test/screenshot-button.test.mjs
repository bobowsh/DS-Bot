// The screenshot button on the desktop: a cancelled capture must free the button, and the
// next click must reach the plugin instead of being swallowed by a button that is still busy.
//
// The button is driven directly here (a mini React with the same hook shapes): the plugin's
// routes are answered by a fake fetch, so no capture, no Electron and no user data are needed.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    contents: "export { ScreenshotButton } from './app/ui/src/screenshot-button.js'",
    resolveDir: fileURLToPath(new URL('../..', import.meta.url)),
    loader: 'js',
  },
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  write: false,
  logLevel: 'silent',
  nodePaths: [fileURLToPath(new URL('../node_modules', import.meta.url))],
  external: ['react', 'react-dom'],
  plugins: [{
    name: 'shot-stubs',
    setup(bundler) {
      // The real copy comes with the plugin's own wording; the button asks for the translated
      // text, and the test only cares that the wording reaches the button.
      bundler.onResolve({ filter: /ds-bot\/src\/client\/i18n\.js$/ }, () => ({ path: 'i18n.js', namespace: 'shot-stub' }))
      bundler.onLoad({ filter: /.*/, namespace: 'shot-stub' }, () => ({
        contents: 'export const t = key => key',
        loader: 'js',
      }))
    },
  }],
})

// The plugin answers: the first session ends as a cancelled one, later ones as a finished one.
const calls = []
const plugin = {
  stateCalls: 0,
  async fetch(url) {
    calls.push(url)
    if (url === '/shot/api/capture') return json({ ok: true })
    if (url === '/shot/api/state') {
      plugin.stateCalls += 1
      // The state before the capture is the finished session from before; the sessions that
      // follow end as cancelled.
      return json(plugin.stateCalls === 1 ? { at: 1, result: 'ok' } : { at: 2, result: 'cancel' })
    }
    if (url === '/shot/api/last') return json({ data: 'PNG' })
    return json({})
  },
}
const json = body => ({ ok: true, status: 200, json: async () => body })

// A mini React with the hooks the button uses; the state cells live across renders.
const cells = []
let cursor = 0
const react = {
  Fragment: 'fragment',
  createElement: (type, props, ...children) => ({ type, props: { ...props, children: children.flat() } }),
  useState: (initial) => {
    const at = cursor++
    if (!cells[at]) cells[at] = { value: typeof initial === 'function' ? initial() : initial }
    return [cells[at].value, next => { cells[at].value = typeof next === 'function' ? next(cells[at].value) : next }]
  },
  useRef: (initial) => { const at = cursor++; if (!cells[at]) cells[at] = { current: initial }; return cells[at] },
  useEffect: () => {},
  useCallback: fn => fn,
}

const mod = { exports: {} }
const sandbox = {
  module: mod,
  exports: mod.exports,
  require: (name) => {
    if (name === 'react') return react
    if (name === 'react-dom') return { createPortal: node => node }
    throw new Error('unexpected require ' + name)
  },
  fetch: (...args) => plugin.fetch(...args),
  AbortSignal,
  AbortController,
  URL,
  console: { ...console, error() {} },
  setTimeout,
  clearTimeout,
}
runInNewContext(outputFiles[0].text, sandbox)
const { ScreenshotButton } = mod.exports

const render = onImage => { cursor = 0; return ScreenshotButton({ onImage }) }
const click = element => element.props.onClick({ preventDefault() {} })
const settle = ms => new Promise(resolve => setTimeout(resolve, ms))

test('a cancelled capture frees the button, and the next click reaches the plugin', async () => {
  const staged = []
  const first = render(data => staged.push(data))
  assert.equal(first.props.disabled, false, 'the button starts free')

  click(first)
  await settle(60)
  const busy = render(data => staged.push(data))
  assert.equal(busy.props.disabled, true, 'the button is busy while the overlay is up')

  // The session ends as cancelled: the wait ends at once, with the picture of no session.
  await settle(900)
  const after = render(data => staged.push(data))
  assert.equal(after.props.disabled, false, 'the button is free again after a cancelled capture')
  assert.equal(after.props.title, 'The screenshot was cancelled', 'and it says what happened')
  assert.deepEqual(staged, [], 'a cancelled capture stages no picture')

  const captures = calls.filter(url => url === '/shot/api/capture').length
  click(after)
  await settle(60)
  assert.equal(
    calls.filter(url => url === '/shot/api/capture').length,
    captures + 1,
    'the next click reaches the plugin instead of being swallowed',
  )
})
