// check-load-modules 的判据：loadModules 的解构槽位、import 数与我们的三个定制模块。
//
// 这个门禁挡的是 2026-11-29 那次事故：合上游 0.4.2 时解构数组里的 factory / autoImports /
// importPlugin 三个槽位被上游版本覆盖，而下面三行赋值还在，打出来的包一启动就
// "ReferenceError: factory is not defined"，用户看到「LinkHarness 没能启动」。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkLoadModules, CUSTOM_MODULES, CUSTOM_IDENTIFIERS, CUSTOM_SLOTS, TOP_LEVEL_DEFINITIONS, loadModulesShape } from '../scripts/check-load-modules.mjs'

/** 一个带三个定制模块的 app 目录，main.js 的内容由 main 给出。 */
function appWith(main, { modules = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ds-bot-loadmodules-'))
  const appDir = join(root, 'app')
  mkdirSync(join(appDir, 'src'), { recursive: true })
  writeFileSync(join(appDir, 'src', 'main.mjs'), main, 'utf8')
  if (modules) {
    for (const name of Object.values(CUSTOM_MODULES)) {
      writeFileSync(join(appDir, 'src', name.replace('./', '')), 'export {}\n', 'utf8')
    }
  }
  return { root, appDir }
}

const GOOD = `let installFactoryResources, removeDshHomeVariableWithNotice
let installImportPlugin
const places0 = () => ({ dataDir: '.' })
function bundledDataHome(dataDir) { return dataDir }
async function loadModules() {
  const [browser, views, factory, autoImports, importPlugin] = await Promise.all([
    import('./bot-browser.mjs'), import('./bot-views.mjs'),
    import('./factory.mjs'), import('./auto-import.mjs'), import('./import-plugin.mjs'),
  ])
  ;({ installFactoryResources } = factory)
  ;({ removeDshHomeVariableWithNotice } = autoImports)
  ;({ installImportPlugin } = importPlugin)
}
`

test('a main that wires the custom modules in passes', t => {
  const { root, appDir } = appWith(GOOD)
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const result = checkLoadModules({ appDir })
  assert.deepEqual(result.problems, [])
  assert.equal(result.ok, true)
  assert.equal(result.slots, result.imports)
})

test('a main that lost a custom slot fails and names it', t => {
  // The upstream shape: the custom slots are gone, the assignments below them are not.
  const { root, appDir } = appWith(`async function loadModules() {
  const [browser, views] = await Promise.all([
    import('./bot-browser.mjs'), import('./bot-views.mjs'),
  ])
  ;({ installFactoryResources } = factory)
}
`)
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const result = checkLoadModules({ appDir })
  assert.equal(result.ok, false)
  for (const name of CUSTOM_SLOTS) {
    assert.ok(result.problems.some(p => p.includes(`"${name}" slot`)), `the problem names ${name}: ${result.problems.join(' | ')}`)
  }
})

test('a slot that imports the wrong module fails', t => {
  const { root, appDir } = appWith(`async function loadModules() {
  const [factory, autoImports, importPlugin] = await Promise.all([
    import('./bot-views.mjs'), import('./auto-import.mjs'), import('./import-plugin.mjs'),
  ])
}
`)
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const result = checkLoadModules({ appDir })
  assert.equal(result.ok, false)
  assert.ok(result.problems.some(p => p.includes('the "factory" slot imports')), result.problems.join(' | '))
})

test('a destructuring that names more modules than it imports fails', t => {
  const { root, appDir } = appWith(`async function loadModules() {
  const [browser, views, factory, autoImports, importPlugin] = await Promise.all([
    import('./bot-browser.mjs'), import('./bot-views.mjs'), import('./factory.mjs'),
  ])
}
`)
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const result = checkLoadModules({ appDir })
  assert.equal(result.ok, false)
  assert.ok(result.problems.some(p => p.includes('one for one')), result.problems.join(' | '))
})

test('a missing custom module file fails', t => {
  const { root, appDir } = appWith(GOOD, { modules: false })
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const result = checkLoadModules({ appDir })
  assert.equal(result.ok, false)
  assert.ok(result.problems.some(p => p.includes('is missing from src/')), result.problems.join(' | '))
})

test('a main whose slot assignments have no let declarations fails', t => {  // The 0.4.2 shape: the slots and the assignments came back, but the top-level
  // let declarations did not — the app throws "ReferenceError: ... is not defined".
  const { root, appDir } = appWith(`let nothing
async function loadModules() {
  const [browser, views, factory, autoImports, importPlugin] = await Promise.all([
    import('./bot-browser.mjs'), import('./bot-views.mjs'),
    import('./factory.mjs'), import('./auto-import.mjs'), import('./import-plugin.mjs'),
  ])
  ;({ installFactoryResources } = factory)
  ;({ removeDshHomeVariableWithNotice } = autoImports)
  ;({ installImportPlugin } = importPlugin)
}
`)
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const result = checkLoadModules({ appDir })
  assert.equal(result.ok, false)
  for (const name of CUSTOM_IDENTIFIERS) {
    assert.ok(result.problems.some(p => p.includes(`"let" declaration for "${name}"`)), `the problem names ${name}: ${result.problems.join(' | ')}`)
  }
})

test('a main that declares the slot identifiers passes', () => {
  // The real main.mjs must declare every slot assignment target at the top level.
  const source = readFileSync(new URL('../src/main.mjs', import.meta.url), 'utf8')
  for (const name of CUSTOM_IDENTIFIERS) {
    assert.ok(new RegExp(`^let [^\\n]*\\b${name}\\b`, 'm').test(source), `src/main.mjs declares ${name} with let`)
  }
})

test('a main that calls a top-level helper with no definition fails', t => {
  // The places0 shape: the calls came back from a merge, the definition did not —
  // "ReferenceError: places0 is not defined" at boot.
  const { root, appDir } = appWith(`let installFactoryResources, removeDshHomeVariableWithNotice
let installImportPlugin
async function loadModules() {
  const [browser, views, factory, autoImports, importPlugin] = await Promise.all([
    import('./bot-browser.mjs'), import('./bot-views.mjs'),
    import('./factory.mjs'), import('./auto-import.mjs'), import('./import-plugin.mjs'),
  ])
  ;({ installFactoryResources } = factory)
  ;({ removeDshHomeVariableWithNotice } = autoImports)
  ;({ installImportPlugin } = importPlugin)
}
function later() { return places0().dataDir }
`)
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const result = checkLoadModules({ appDir })
  assert.equal(result.ok, false)
  assert.ok(result.problems.some(p => p.includes('no top-level definition for "places0"')), result.problems.join(' | '))
})

test('a main that defines the watched top-level helpers passes', () => {
  // The real main.mjs must define every watched identifier at the top level.
  const source = readFileSync(new URL('../src/main.mjs', import.meta.url), 'utf8')
  for (const name of TOP_LEVEL_DEFINITIONS) {
    assert.ok(new RegExp(`^let [^\\n]*\\b${name}\\b|^const ${name}\\b|^function ${name}\\b`, 'm').test(source), `src/main.mjs defines ${name} at the top level`)
  }
})

test('the shape reader counts slots and imports', () => {
  const shape = loadModulesShape(GOOD)
  assert.equal(shape.slots.length, 5)
  assert.equal(shape.imports.length, 5)
  assert.deepEqual(shape.imports.slice(2), ['./factory.mjs', './auto-import.mjs', './import-plugin.mjs'])
})
