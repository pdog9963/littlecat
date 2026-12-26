import path from 'node:path'
import {
  diskFs,
  findDshHome,
  findHostInfo,
  invalidateHostCache,
  isFile,
  laomaoStateDir,
  readText,
} from './host-path.js'
import { checkExtracted } from './extract.js'
import { verifyTree } from './integrity.js'

const SHADOW_SUFFIX = '.dsh-laomao-shadow'
const SHADOW_STATE = 'shadow.json'
const PRESTART_NAME = 'prestart.cmd'

function shadowStatePath(dshHome = findDshHome()) {
  return path.join(laomaoStateDir(dshHome), SHADOW_STATE)
}

function writeShadowState(payload, dshHome = findDshHome()) {
  const fp = shadowStatePath(dshHome)
  try {
    diskFs().mkdirSync(path.dirname(fp), { recursive: true })
    diskFs().writeFileSync(fp, JSON.stringify(payload, null, 2), 'utf8')
    return true
  } catch {
    return false
  }
}

export function shadowPathFor(asar) {
  return String(asar) + SHADOW_SUFFIX
}

function siblingAsar(info) {
  if (info && info.asar) return info.asar
  if (!info || !info.root) return null
  const root = path.normalize(String(info.root))
  const appDir = path.basename(root) === 'dsh' ? path.dirname(root) : root
  const resources = path.dirname(appDir)
  const candidates = [
    path.join(resources, 'app.asar'),
    path.join(appDir, 'app.asar'),
  ]
  for (const cand of candidates) {
    if (isFile(cand)) return cand
  }
  return null
}

export function describeLive(options = {}) {
  const info = findHostInfo(options)
  const extracted = checkExtracted(info)
  const asar = siblingAsar(info)
  const asarExists = Boolean(asar) && isFile(asar)
  const appDir = extracted.appDir || null
  const appDirReady = Boolean(appDir) && isDirectorySafe(appDir)

  if (asarExists && appDirReady) {
    return {
      live: 'asar',
      patched: 'extracted',
      shadowed: true,
      root: info.root || null,
      appDir,
      asar,
      shadowPath: shadowPathFor(asar),
      note: 'app.asar 与解包目录同时存在，Electron 优先加载 app.asar：补丁只落在解包目录，运行时读不到',
    }
  }

  if (asarExists && !appDirReady) {
    return {
      live: 'asar',
      patched: 'asar',
      shadowed: true,
      root: null,
      appDir,
      asar,
      shadowPath: shadowPathFor(asar),
      note: '源码还在 app.asar 里，需要先解包再让 asar 让位',
    }
  }

  if (appDirReady) {
    return {
      live: 'extracted',
      patched: 'extracted',
      shadowed: false,
      root: info.root || null,
      appDir,
      asar: null,
      shadowPath: null,
      note: '解包目录是唯一副本，补丁直接生效',
    }
  }

  return {
    live: 'none',
    patched: 'none',
    shadowed: false,
    root: info.root || null,
    appDir,
    asar: asar || null,
    shadowPath: asar ? shadowPathFor(asar) : null,
    note: '找不到宿主',
  }
}

function isDirectorySafe(dir) {
  try {
    return diskFs().statSync(dir).isDirectory()
  } catch {
    return false
  }
}

export function asarYields(options = {}) {
  const state = describeLive(options)
  if (!state.shadowed && state.live === 'extracted') {
    return { ok: true, reason: 'not-shadowed', restartRequired: false, ...state }
  }
  if (state.patched !== 'extracted' || !state.appDir) {
    return { ok: false, reason: 'needs-extract', restartRequired: false, ...state }
  }
  if (!state.asar || !isFile(state.asar)) {
    return { ok: false, reason: 'asar-missing', restartRequired: false, ...state }
  }

  const gate = options.integrity || verifyTree(undefined, { asar: state.asar })
  if (!gate.ok) {
    return {
      ok: false,
      reason: 'tree-corrupt',
      restartRequired: false,
      detail: gate,
      hint: '解包树有 ' + gate.missing.length + ' 个缺失 / ' + gate.corrupt.length +
        ' 个损坏文件，让位后 DSH 会直接崩溃。先调用 laomao_repair 从 asar 还原，再让位',
      ...state,
    }
  }

  if (options.dryRun === true) {
    return { ok: false, reason: 'needs-yield', restartRequired: true, integrity: gate, ...state }
  }

  const io = diskFs()
  const target = state.shadowPath
  try {
    if (isFile(target)) {
      try { io.unlinkSync(target) } catch { /* 旧的让位副本，覆盖前先试删 */ }
    }
    io.renameSync(state.asar, target)
    writeShadowState({
      asar: state.asar,
      movedTo: target,
      at: new Date().toISOString(),
      integrity: { checked: gate.checked, missing: 0, corrupt: 0 },
    })
    invalidateHostCache()
    return {
      ok: true,
      reason: 'yielded',
      restartRequired: true,
      asar: state.asar,
      movedTo: target,
      integrity: gate,
      ...state,
      shadowed: false,
      live: 'extracted',
    }
  } catch (err) {
    const code = err && err.code ? err.code : ''
    return {
      ok: false,
      reason: code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' ? 'locked-by-running-host' : 'rename-failed',
      message: err && err.message ? err.message : String(err),
      restartRequired: true,
      prestartScript: prestartScriptPath(),
      ...state,
    }
  }
}

export function asarRestore() {
  const info = findHostInfo()
  const candidates = []
  const asar = siblingAsar(info)
  if (asar) candidates.push(shadowPathFor(asar))
  const dshHome = findDshHome()
  const statePath = path.join(laomaoStateDir(dshHome), 'shadow.json')
  const raw = readText(statePath)
  if (raw) {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed.movedTo === 'string') candidates.push(parsed.movedTo)
      if (parsed && typeof parsed.asar === 'string') candidates.push(parsed.asar)
    } catch { /* 状态文件坏了就只靠推断路径 */ }
  }
  for (const cand of candidates) {
    if (!cand || !isFile(cand) || !cand.endsWith(SHADOW_SUFFIX)) continue
    const original = cand.slice(0, -SHADOW_SUFFIX.length)
    if (isFile(original)) continue
    try {
      diskFs().renameSync(cand, original)
      invalidateHostCache()
      return { ok: true, reason: 'restored', asar: original, restartRequired: true }
    } catch (err) {
      return { ok: false, reason: 'restore-failed', message: err && err.message ? err.message : String(err) }
    }
  }
  return { ok: false, reason: 'nothing-to-restore' }
}

export function prestartScriptPath(dshHome = findDshHome()) {
  return path.join(laomaoStateDir(dshHome), PRESTART_NAME)
}

export function prestartHelperPath(dshHome = findDshHome()) {
  return path.join(laomaoStateDir(dshHome), 'prestart.mjs')
}

const HELPER_SOURCE = [
  "import * as live from '__LIVE_MODULE__'",
  '',
  'const state = live.describeLive()',
  "console.log('[dsh-laomao] live=' + state.live + ' patched=' + state.patched + ' shadowed=' + state.shadowed)",
  '',
  'if (!state.shadowed) {',
  "  console.log('[dsh-laomao] nothing to yield')",
  '  process.exit(0)',
  '}',
  '',
  'const outcome = live.asarYields()',
  "if (outcome.ok) {",
  "  console.log('[dsh-laomao] yielded: ' + outcome.movedTo)",
  '  process.exit(0)',
  '}',
  '',
  "console.log('[dsh-laomao] yield refused: ' + outcome.reason)",
  'if (outcome.hint) console.log(outcome.hint)',
  'if (outcome.detail) console.log(JSON.stringify(outcome.detail))',
  'process.exit(3)',
].join('\n')

export function writePrestartScript(options = {}) {
  const state = describeLive(options)
  const fp = prestartScriptPath()
  const helper = prestartHelperPath()
  const dir = path.dirname(fp)
  const resDir = state.asar
    ? path.dirname(state.asar)
    : state.appDir
      ? path.dirname(state.appDir)
      : '%RES%'
  const moduleUrl = String(options.liveModule || new URL('./live.js', import.meta.url).href)
  const lines = [
    "@echo off",
    "setlocal EnableExtensions",
    "rem dsh-laomao prestart: wait for DSH exit, verify the extracted tree, then let resources\\app take over",
    'set "RES=' + resDir + '"',
    'set "HELPER=' + helper + '"',
    "set \"LOG=%USERPROFILE%\\.dsh\\dsh-laomao\\prestart.log\"",
    "echo [dsh-laomao] prestart> \"%LOG%\"",
    "if not exist \"%RES%\\app\\package.json\" goto :missing_app",
    "if not exist \"%RES%\\app.asar\" goto :already",
    "where node >nul 2>nul",
    "if errorlevel 1 goto :no_node",
    "set /a TRIES=0",
    ":attempt",
    "set /a TRIES+=1",
    "echo [dsh-laomao] attempt %TRIES% >> \"%LOG%\"",
    "node \"%HELPER%\" >> \"%LOG%\" 2>&1",
    "if not errorlevel 1 goto :success",
    "if %TRIES% GEQ 240 goto :giveup",
    "timeout /t 2 /nobreak >nul",
    "goto :attempt",
    ":success",
    "echo [dsh-laomao] done: resources\\app is now the live tree, start DeepSeek Harness>> \"%LOG%\"",
    "type \"%LOG%\"",
    "echo.",
    "echo DeepSeek Harness can be started now. Press any key to close this window.",
    "pause >nul",
    "exit /b 0",
    ":already",
    "echo [dsh-laomao] app.asar already yielded>> \"%LOG%\"",
    "type \"%LOG%\"",
    "exit /b 0",
    ":missing_app",
    "echo [dsh-laomao] extracted app dir missing, nothing to do>> \"%LOG%\"",
    "type \"%LOG%\"",
    "pause",
    "exit /b 1",
    ":no_node",
    "echo [dsh-laomao] node not found on PATH, cannot verify tree>> \"%LOG%\"",
    "type \"%LOG%\"",
    "pause",
    "exit /b 4",
    ":giveup",
    "echo [dsh-laomao] gave up after %TRIES% attempts: app.asar is still locked. Quit DeepSeek Harness completely and run this script again.>> \"%LOG%\"",
    "type \"%LOG%\"",
    "pause",
    "exit /b 3",
  ]
  try {
    diskFs().mkdirSync(dir, { recursive: true })
    diskFs().writeFileSync(helper, HELPER_SOURCE.replace('__LIVE_MODULE__', moduleUrl), 'utf8')
    diskFs().writeFileSync(fp, lines.join('\r\n') + '\r\n', 'utf8')
    return { ok: true, path: fp, helper, live: state.live, shadowed: state.shadowed }
  } catch (err) {
    return { ok: false, reason: 'write-failed', message: err && err.message ? err.message : String(err) }
  }
}
