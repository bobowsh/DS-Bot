// One script for every step of the openwiki workflow, so the same logic runs on a
// Linux runner and on a Windows host runner (where the interpreter in PATH may be a
// WSL bash rather than Git Bash). Each workflow step calls one subcommand.
//
// Usage: node scripts/openwiki-run.mjs <check|verify|install|generate|commit|report>
//
// Environment (set by the workflow from repository secrets):
//   OPENAI_COMPATIBLE_API_KEY   bare key, without a leading "Bearer "
//   OPENAI_COMPATIBLE_BASE_URL  gateway root, e.g. http://192.168.1.102:8326/v1
//   OPENWIKI_MODEL_ID           model id served by that gateway
// Optional: INPUT_MODE (init|update), INPUT_LANGUAGE, INPUT_DRY_RUN.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const step = process.argv[2] ?? ''
const workspace = process.env.GITHUB_WORKSPACE ?? process.cwd()
const bareKey = (process.env.OPENAI_COMPATIBLE_API_KEY ?? '').replace(/^Bearer\s+/i, '').trim()
const baseUrl = (process.env.OPENAI_COMPATIBLE_BASE_URL ?? '').trim().replace(/\/$/, '')
const modelId = (process.env.OPENWIKI_MODEL_ID ?? '').trim()

const fail = (message, code = 1) => { console.error(message); process.exit(code) }
const run = (command, args, options = {}) => {
  console.log(`$ ${command} ${args.join(' ')}`)
  return spawnSync(command, args, { stdio: 'inherit', cwd: workspace, shell: process.platform === 'win32', ...options })
}

/** The gateway root is not authenticated for /models, so only a real completion proves the key. */
async function verifyGateway() {
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${bareKey}` },
    body: JSON.stringify({ model: modelId, messages: [{ role: 'user', content: 'reply with ok' }], max_tokens: 8, stream: false }),
    signal: AbortSignal.timeout(45_000),
  })
  const body = await response.text()
  if (!response.ok) fail(`gateway refused: HTTP ${response.status} ${body.slice(0, 300)}`)
  console.log(`gateway ok: HTTP ${response.status} (model ${modelId})`)
}

function listGenerated() {
  for (const name of ['openwiki', 'wiki']) {
    const dir = join(workspace, name)
    if (!existsSync(dir)) continue
    let count = 0
    const walk = current => {
      for (const entry of readdirSync(current)) {
        const full = join(current, entry)
        if (statSync(full).isDirectory()) walk(full)
        else if (entry.endsWith('.md')) count += 1
      }
    }
    walk(dir)
    console.log(`${name}: ${count} markdown file(s)`)
    return name
  }
  return ''
}

async function main() {
  if (step === 'check') {
    console.log(`workspace: ${workspace}`)
    console.log(`platform: ${process.platform} ${process.arch} | node ${process.versions.node}`)
    const [major, minor] = process.versions.node.split('.').map(Number)
    if (major < 22 || (major === 22 && minor < 22)) fail(`openwiki needs node >= 22.22.0, runner has ${process.versions.node}`)
    const missing = []
    if (bareKey === '') missing.push('OPENAI_COMPATIBLE_API_KEY')
    if (baseUrl === '') missing.push('OPENAI_COMPATIBLE_BASE_URL')
    if (modelId === '') missing.push('OPENWIKI_MODEL_ID')
    if (missing.length > 0) {
      console.log(`Missing repository secret(s): ${missing.join(', ')}`)
      console.log('Add them in Settings -> Secrets, then re-run. See docs/openwiki.md.')
      writeFileSync(process.env.GITHUB_OUTPUT ?? 'openwiki-configured.txt', 'configured=false\n', { flag: 'a' })
      return
    }
    const prefixed = /^Bearer\s+/i.test(process.env.OPENAI_COMPATIBLE_API_KEY ?? '')
    console.log(`gateway: ${baseUrl} | model: ${modelId} | key looks prefixed: ${prefixed ? 'yes (stripped)' : 'no'}`)
    writeFileSync(process.env.GITHUB_OUTPUT ?? 'openwiki-configured.txt', 'configured=true\n', { flag: 'a' })
    return
  }

  if (step === 'verify') { await verifyGateway(); return }

  if (step === 'install') {
    // Install into a prefix outside the checkout: this repository has no root
    // package.json, and a local install would create one and dirty the tree.
    // The NAS runner mounts a persistent cache at /openwiki-cache (runner config
    // valid_volumes), so the CLI is installed once and reused on every run;
    // elsewhere fall back to a throwaway RUNNER_TEMP prefix.
    const persist = process.env.OPENWIKI_PERSIST_HOME ?? ''
    const prefix = (persist && existsSync(persist))
      ? join(persist, 'cli')
      : join(process.env.RUNNER_TEMP ?? process.env.TEMP ?? workspace, 'openwiki-cli')
    const bin = process.platform === 'win32'
      ? join(prefix, 'node_modules', '.bin', 'openwiki.cmd')
      : join(prefix, 'node_modules', '.bin', 'openwiki')
    mkdirSync(prefix, { recursive: true })
    if (existsSync(bin)) {
      console.log(`openwiki already installed at ${bin}, skipping npm install`)
      return
    }
    console.log(`installing openwiki into ${prefix}`)
    const result = run('npm', ['install', '--no-audit', '--no-fund', '--prefix', prefix, 'openwiki@0.9.0'])
    if (result.status !== 0) fail(`npm install failed with ${String(result.status)}`)
    if (!existsSync(bin)) fail(`openwiki binary not found at ${bin}`)
    console.log(`openwiki installed: ${bin}`)
    return
  }

  if (step === 'generate') {
    const mode = (process.env.INPUT_MODE ?? 'update') === 'init' ? '--init' : '--update'
    const language = process.env.INPUT_LANGUAGE ?? 'zh'
    if ((process.env.INPUT_DRY_RUN ?? 'false') === 'true') {
      console.log(`dry_run: would run openwiki run --print --language ${language} ${mode}`)
      return
    }
    const env = {
      ...process.env,
      OPENWIKI_PROVIDER: 'openai-compatible',
      OPENAI_COMPATIBLE_API_KEY: bareKey,
      OPENAI_COMPATIBLE_BASE_URL: baseUrl,
      OPENWIKI_MODEL_ID: modelId,
      OPENWIKI_TELEMETRY_DISABLED: '1',
      CI: '1',
    }
    const persist = process.env.OPENWIKI_PERSIST_HOME ?? ''
    const prefix = (persist && existsSync(persist))
      ? join(persist, 'cli')
      : join(process.env.RUNNER_TEMP ?? process.env.TEMP ?? workspace, 'openwiki-cli')
    const bin = process.platform === 'win32'
      ? join(prefix, 'node_modules', '.bin', 'openwiki.cmd')
      : join(prefix, 'node_modules', '.bin', 'openwiki')
    if (!existsSync(bin)) fail(`openwiki is not installed; run the install step first (${bin})`)
    console.log(`$ openwiki run --print --language ${language} ${mode}`)
    const result = spawnSync(bin, ['run', '--print', '--language', language, mode], { stdio: 'inherit', cwd: workspace, env, shell: process.platform === 'win32' })
    console.log(`openwiki exit: ${String(result.status)}`)
    listGenerated()
    if (result.status !== 0) fail('openwiki failed; see the log above', result.status ?? 1)
    return
  }

  if (step === 'commit') {
    const target = listGenerated()
    if (target === '') { console.log('no wiki directory was produced; nothing to commit'); return }
    run('git', ['config', 'user.name', 'openwiki-bot'])
    run('git', ['config', 'user.email', 'openwiki-bot@users.noreply.github.com'])
    run('git', ['add', target])
    const staged = spawnSync('git', ['diff', '--cached', '--quiet'], { cwd: workspace, shell: process.platform === 'win32' })
    if (staged.status === 0) { console.log('wiki is already up to date'); return }
    run('git', ['commit', '-m', 'docs(wiki): refresh generated wiki'])
    const branch = process.env.GITHUB_REF_NAME ?? 'dev'
    const pushed = run('git', ['push', 'origin', `HEAD:${branch}`])
    if (pushed.status !== 0) fail(`git push failed with ${String(pushed.status)}`)
    return
  }

  if (step === 'report') {
    console.log('Auth error -> the stored key is wrong/expired (store the BARE key, no "Bearer ").')
    console.log(`Conn error -> the runner cannot reach ${baseUrl || '(base URL unset)'}.`)
    const log = join(workspace, 'openwiki.log')
    if (existsSync(log)) console.log(readFileSync(log, 'utf8').split(/\r?\n/).slice(-60).join('\n'))
    return
  }

  fail(`unknown step: ${step}`, 2)
}

await main()
