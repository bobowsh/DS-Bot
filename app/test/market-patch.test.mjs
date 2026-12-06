import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, test } from 'node:test'
import { entryListSchema } from '@deepseek-ai/cordis-plugin-include'
import { composeEntries } from '@deepseek-ai/dsh-app-boot'
import { load } from 'js-yaml'
import { MARKET_NPM_FILE_SOURCES, MARKET_PATCH_NAME, reconcileMarketSources } from '../src/market-patch.mjs'

const MARKET = '@deepseek-ai/dsh-plugin-market'

// A stand-in profile, the shape loadAppProfile returns.
function profile(user = []) {
  const dir = mkdtempSync(join(tmpdir(), 'ds-bot-market-patch-'))
  return {
    name: 'ds-bot', dir, patchPath: join(dir, 'cordis.patch.yml'), skippedBundles: [],
    layers: [
      { packageName: '@deepseek-ai/dsh-base', packageDir: '', patchPaths: [], patches: [{ insert: [{ id: 'plugin-market', name: MARKET }] }] },
    ],
    patches: user,
  }
}

describe('reconcileMarketSources', () => {
  const made = []
  const track = (user = []) => { const p = profile(user); made.push(p.dir); return p }
  after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }) })

  test('writes the overlay and pins npmmirror as the first npm file CDN', () => {
    const p = track()
    const { patchFiles } = reconcileMarketSources(p)
    assert.deepEqual(patchFiles, [join(p.dir, '..', MARKET_PATCH_NAME)])
    const overlay = load(readFileSync(patchFiles[0], 'utf8'), { schema: entryListSchema })
    const composed = composeEntries([...p.layers.map(layer => layer.patches), p.patches, overlay]).find(entry => entry.id === 'plugin-market')
    assert.equal(composed.config.detailNpmFileSources[0], 'npmmirror')
    assert.deepEqual(composed.config.detailNpmFileSources, MARKET_NPM_FILE_SOURCES)
  })

  test('overrides a user row for the same entry without disabling it', () => {
    const p = track([{ id: 'plugin-market', name: MARKET, config: { fetchTimeoutMs: 9000 } }])
    const { patchFiles } = reconcileMarketSources(p)
    const overlay = load(readFileSync(patchFiles[0], 'utf8'), { schema: entryListSchema })
    assert.ok(overlay.every(patch => !patch.disabled), 'no whole-row disable')
    const composed = composeEntries([...p.layers.map(layer => layer.patches), p.patches, overlay]).find(entry => entry.id === 'plugin-market')
    assert.equal(composed.config.detailNpmFileSources[0], 'npmmirror')
    assert.equal(composed.config.fetchTimeoutMs, 9000, 'the user\'s own fields stand')
  })
})
