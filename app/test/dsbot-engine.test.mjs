import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import * as enginePlugin from '../engine/index.js'

describe('dsbot-engine', () => {
  // The window's page is DSH Web's front end, and that bundle owns the webserver's
  // fallback seat through its `frontend-static` plugin. A second fallback here would
  // throw ("webserver: fallback already registered") and take the whole profile down,
  // so the engine claims no seat at all.
  test('claims no webserver fallback and no route', async () => {
    const ctx = new Context()
    const fallbacks = []
    const routes = []
    ctx.provide('webServer', {
      registerFallback: (fallback) => { fallbacks.push(fallback); return () => {} },
      register: (route) => { routes.push(route); return () => {} },
    })
    ctx.provide('connection', { authorizeIndex: () => true })
    const engine = ctx.plugin(enginePlugin)
    await engine.await()
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(fallbacks, [])
    assert.deepEqual(routes, [])
  })
})
