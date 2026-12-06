// The plugin market reads each published plugin's files from npm CDNs in the configured
// order (@deepseek-ai/dsh-plugin-detail: jsDelivr, unpkg, npmmirror by default). On this
// network the first two are slow to unusable, so the Host pins npmmirror first through a
// `--patch` overlay next to the profiles (`<DSH_HOME>/profiles/market.patch.yml`), which
// DSH reads only through `patchFiles` — the same config-layer shape as office.patch.yml,
// not a patch to the market package itself.
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { composeEntries } from '@deepseek-ai/dsh-app-boot'
import { stringify } from 'yaml'

export const MARKET_PATCH_NAME = 'market.patch.yml'

// npmmirror first: the CDN that answers fast on this network; the other two stay as fallback.
export const MARKET_NPM_FILE_SOURCES = ['npmmirror', 'jsdelivr', 'unpkg']

/**
 * Write the market overlay next to the profiles and report it for `patchFiles`. The
 * detail read order is plain config, so the overlay is written every launch; the user's
 * own patch rows for the same entry id keep their place through the override below.
 * @param {import('@deepseek-ai/dsh-app-boot').Profile} profile
 * @returns {{ patchFiles: string[] }} the `patchFiles` addition for this launch
 */
export function reconcileMarketSources(profile) {
  const file = join(dirname(profile.dir), MARKET_PATCH_NAME)
  const entries = composeEntries([...profile.layers.map(layer => layer.patches), profile.patches])
  const desired = [
    {
      id: 'plugin-market', name: '@deepseek-ai/dsh-plugin-market',
      // The user's own fields on the row stand; only the CDN order is ours.
      config: { ...entries.find(entry => entry.id === 'plugin-market')?.config, detailNpmFileSources: MARKET_NPM_FILE_SOURCES },
    },
  ]
  const existing = new Set(entries.map(entry => entry.id))
  const inserted = desired.filter(entry => !existing.has(entry.id))
  const overridden = desired.filter(entry => existing.has(entry.id)).map(entry => ({ ...entry, disabled: false }))
  const patches = [...(inserted.length > 0 ? [{ insert: inserted }] : []), ...overridden]
  writeFileSync(file, stringify(patches), 'utf8')
  return { patchFiles: [file] }
}
