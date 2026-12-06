// The classic DSH web interface under /classic/: the route that serves the legacy
// frontend on the same origin as the desktop UI, so third-party plugins whose UI
// declares the old `dsh.client` surface have a place to live again.
//
// What the test owns: that a request under the prefix maps onto the classic dist
// (index and assets), that the index is authorized like the main UI's, and that a
// path outside the dist is refused rather than served.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createClassicResource, resolveClassicDistIndex } from '../engine/index.js'

/** A throwaway directory holding a tiny classic dist. */
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'ds-classic-'))
  mkdirSync(join(dir, 'assets'), { recursive: true })
  writeFileSync(join(dir, 'index.html'), '<html><head></head><body>classic</body></html>', 'utf8')
  writeFileSync(join(dir, 'assets', 'app.js'), 'export default 1\n', 'utf8')
  return dir
}

/** A resource over the fixture dist, with the authorizer's answers recorded. */
function resourceFor(dir, { authorized = true } = {}) {
  const asked = []
  const resource = createClassicResource({
    distIndex: join(dir, 'index.html'),
    authorizeIndex: (request) => {
      asked.push(new URL(request.url).pathname)
      if (authorized) return undefined
      return new Response('unauthorized', { status: 401 })
    },
    indexTap: (html) => html.replace('<head>', '<head><base href="./">'),
  })
  return { resource, asked }
}

test('the classic index is served at the prefix and carries a base href', async () => {
  const dir = fixture()
  try {
    const { resource } = resourceFor(dir)
    const response = await resource(new Request('http://127.0.0.1/classic/'), undefined)
    assert.equal(response.status, 200)
    const body = await response.text()
    assert.match(body, /<base href="\.\/">/)
    assert.match(body, /classic/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the prefix root without a slash serves the index too', async () => {
  const dir = fixture()
  try {
    const { resource } = resourceFor(dir)
    const response = await resource(new Request('http://127.0.0.1/classic'), undefined)
    assert.equal(response.status, 200)
    assert.match(await response.text(), /<base href="\.\/">/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an asset under the prefix is served from the dist', async () => {
  const dir = fixture()
  try {
    const { resource } = resourceFor(dir)
    const response = await resource(new Request('http://127.0.0.1/classic/assets/app.js'), undefined)
    assert.equal(response.status, 200)
    assert.match(await response.text(), /export default 1/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the index asks for authorization first', async () => {
  const dir = fixture()
  try {
    const { resource, asked } = resourceFor(dir, { authorized: false })
    const response = await resource(new Request('http://127.0.0.1/classic/'), undefined)
    assert.equal(response.status, 401)
    assert.deepEqual(asked, ['/classic/'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an asset does not ask for authorization', async () => {
  const dir = fixture()
  try {
    const { resource, asked } = resourceFor(dir, { authorized: false })
    const response = await resource(new Request('http://127.0.0.1/classic/assets/app.js'), undefined)
    assert.equal(response.status, 200)
    assert.deepEqual(asked, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a path that climbs out of the dist is refused', async () => {
  const dir = fixture()
  try {
    const { resource } = resourceFor(dir)
    const response = await resource(new Request('http://127.0.0.1/classic/../package.json'), undefined)
    assert.ok(response.status === 403 || response.status === 404, `status was ${response.status}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a missing asset answers 404 instead of throwing', async () => {
  const dir = fixture()
  try {
    const { resource } = resourceFor(dir)
    const response = await resource(new Request('http://127.0.0.1/classic/assets/gone.js'), undefined)
    assert.equal(response.status, 404)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the shipped installation resolves the classic dist', () => {
  const index = resolveClassicDistIndex()
  assert.ok(index === null || index.endsWith('index.html'), `unexpected index: ${index}`)
})
