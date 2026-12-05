// 打包前核对 loadModules 的解构槽位：我们的三个定制模块必须在里面，且槽位数与 import 数一致。
//
// 为什么要有它：app/src/main.mjs 的 loadModules 用一个 Promise.all 的解构把各模块拿进来。
// 上游（DeepSeek Harness 的 app）没有我们的出厂插件、自动导入与导入插件逻辑，所以它的
// 解构数组里没有 factory / autoImports / importPlugin 三个槽位；把上游的 main.mjs 合进来时，
// 那行解构常被上游版本覆盖，而下面三行赋值（installFactoryResources /
// removeDshHomeVariableWithNotice / installImportPlugin）还在 —— 结果是打出来的包一启动
// 就 `ReferenceError: factory is not defined`，用户看到「LinkHarness 没能启动」。
//
// 2026-11-29 就出过这一次：上游 d539d0ddf（macOS in-place self-updater）删掉了三个槽位，
// 随后的几次合上游把它又冲掉一次。合并上游 0.3.9 时补对过（f8f51fad8），到 0.4.2 又没了。
//
// 为什么不做通用静态分析（找所有未声明的标识符）：成本高、误报多，而被上游冲掉过的就是
// 这三个。钉死它们 + 槽位与 import 数量一致，就够挡住同类事故。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** 我们的三个定制槽位：上游没有它们，合并上游时最容易被冲掉。 */
export const CUSTOM_SLOTS = ['factory', 'autoImports', 'importPlugin']

/** 这三个槽位各对应哪个模块文件。 */
export const CUSTOM_MODULES = {
  factory: './factory.mjs',
  autoImports: './auto-import.mjs',
  importPlugin: './import-plugin.mjs',
}

/** 三行槽位赋值各写到哪个模块顶层的标识符上，它们必须有 let 声明。 */
export const CUSTOM_IDENTIFIERS = ['installFactoryResources', 'removeDshHomeVariableWithNotice', 'installImportPlugin']

/** main.mjs 顶层必须有定义的标识符：调用在、定义丢就会启动即崩（2026-11-29 的 places0 / bundledDataHome）。 */
export const TOP_LEVEL_DEFINITIONS = ['places0', 'bundledDataHome']

/**
 * 从 main.mjs 的源码里读出 loadModules 的解构结构。
 * @param {string} source - main.mjs 的内容
 * @returns {{ slots: string[], imports: string[] } | undefined}
 */
export function loadModulesShape(source) {
  const match = /const \[([^\]]+)\] = await Promise\.all\(\[(.*?)\]\)/su.exec(source)
  if (match === null) return undefined
  const slots = match[1].split(',').map(part => part.trim()).filter(part => part !== '')
  const imports = [...match[2].matchAll(/import\('([^']+)'\)/gu)].map(m => m[1])
  return { slots, imports }
}

/**
 * 核对 main.mjs 的 loadModules：槽位、import 与三个定制模块。
 * @param {object} options
 * @param {string} options.appDir - the app directory (holds src/main.mjs and src/*.mjs)
 * @returns {{ ok: boolean, problems: string[], slots: number, imports: number }}
 */
export function checkLoadModules({ appDir }) {
  const problems = []
  const mainFile = join(appDir, 'src', 'main.mjs')
  let source
  try {
    source = readFileSync(mainFile, 'utf8')
  } catch {
    return { ok: false, problems: [`main.mjs is missing: ${mainFile}`], slots: 0, imports: 0 }
  }
  const shape = loadModulesShape(source)
  if (shape === undefined) {
    return { ok: false, problems: ['main.mjs has no loadModules destructuring of a Promise.all'], slots: 0, imports: 0 }
  }
  const { slots, imports } = shape
  if (slots.length !== imports.length) {
    problems.push(`the destructuring names ${String(slots.length)} modules but ${String(imports.length)} are imported — they must match one for one, or a module is read as the wrong one`)
  }
  for (const name of CUSTOM_SLOTS) {
    const at = slots.indexOf(name)
    if (at === -1) {
      problems.push(`the destructuring has no "${name}" slot: the app needs it for ${CUSTOM_MODULES[name]}, and merging the upstream app tends to drop it`)
      continue
    }
    if (imports[at] !== CUSTOM_MODULES[name]) {
      problems.push(`the "${name}" slot imports ${imports[at] ?? 'nothing'}, but it must import ${CUSTOM_MODULES[name]}`)
    }
    if (!existsSync(join(appDir, 'src', CUSTOM_MODULES[name].replace('./', '')))) {
      problems.push(`the module ${CUSTOM_MODULES[name]} is missing from src/`)
    }
  }
  for (const name of CUSTOM_IDENTIFIERS) {
    if (!new RegExp(`^let [^\\n]*\\b${name}\\b`, 'm').test(source)) {
      problems.push(`no top-level "let" declaration for "${name}": the slot assignment writes it, and without the declaration the app throws "ReferenceError: ${name} is not defined" at startup (the declaration was lost while merging upstream)`)
    }
  }
  for (const name of TOP_LEVEL_DEFINITIONS) {
    if (!new RegExp(`^let [^\\n]*\\b${name}\\b|^const ${name}\\b|^function ${name}\\b`, 'm').test(source)) {
      problems.push(`no top-level definition for "${name}": main.mjs calls it, and without the definition the app throws "ReferenceError: ${name} is not defined" at startup (the definition was lost while merging upstream)`)
    }
  }
  return { ok: problems.length === 0, problems, slots: slots.length, imports: imports.length }
}

/**
 * 命令行入口。非零退出表示这个包会带一个起不来的主进程。
 * @param {string[]} argv
 * @returns {number} 退出码
 */
export function main(argv) {
  const appDir = argv[0] ?? join('app')
  const result = checkLoadModules({ appDir })
  if (result.ok) {
    console.log(`check-load-modules: ${String(result.slots)} slots match ${String(result.imports)} imports, and the custom modules are wired in`)
    return 0
  }
  console.error('check-load-modules: the app would not start:')
  for (const problem of result.problems) console.error(`  - ${problem}`)
  return 1
}

if (process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1].replaceAll('\\', '/')}`).href) {
  process.exit(main(process.argv.slice(2)))
}
