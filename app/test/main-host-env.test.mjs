// The Host environment: the app hands the Host its own agents home next to the data
// directory, so the Host never reads the user's own ~/.agents.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { app, paths } from './helpers/fake-electron.mjs'
import { hold, state as hostState } from './helpers/fake-host-process.mjs'
import { startApp, waitFor } from './helpers/app-harness.mjs'
import { installHooks } from './helpers/register.mjs'

await installHooks()

test('the Host receives DSH_AGENTS_HOME beside the data directory', async (t) => {
  t.after(() => { app.emit('will-quit'); hostState.release() })
  const { home } = await startApp({ acknowledged: false })
  await waitFor(() => hostState.envs.length > 0, 'start the Host')
  const hostEnv = hostState.envs.at(-1)
  assert.ok(hostEnv, 'host process launched')
  assert.equal(hostEnv.DSH_AGENTS_HOME, join(home, '.agents'))
  assert.equal(hostEnv.DSH_HOME, home, 'the data directory is the Host home, as before')
})
