import path from 'node:path'
import { diskFs, isFile } from './host-path.js'
import { openAsar } from './asar.js'
import { checkExtracted } from './extract.js'
import { patchList } from './patches.js'

const NATIVE_EXT = new Set(['.node', '.dll', '.exe'])
const SHADOW_SUFFIX = '.dsh-laomao-shadow'
const SIGNATURE_BYTES = 32

const NATIVE_MAGIC = [
  [0x4d, 0x5a],
  [0xcf, 0xfa, 0xed, 0xfe],
  [0xfe, 0xed, 0xfa, 0xcf],
  [0xce, 0xfa, 0xed, 0xfe],
  [0xca, 0xfe, 0xba, 0xbe],
  [0x7f, 0x45, 0x4c, 0x46],
]

function resolveArchive(preferred) {
  const candidates = []
  if (preferred) {
    candidates.push(String(preferred))
    candidates.push(String(preferred) + SHADOW_SUFFIX)
  }
  for (const cand of candidates) {
    if (isFile(cand)) return cand
  }
  return null
}

function unpackedDirFor(asarPath) {
  const candidates = []
  if (asarPath.endsWith(SHADOW_SUFFIX)) {
    candidates.push(asarPath.slice(0, -SHADOW_SUFFIX.length) + '.unpacked')
  }
  candidates.push(String(asarPath) + '.unpacked')
  for (const cand of candidates) {
    try {
      if (diskFs().statSync(cand).isDirectory()) return cand
    } catch {
      continue
    }
  }
  return null
}

function patchedRelPaths(info) {
  const skip = new Set()
  let list = []
  try {
    list = patchList() || []
  } catch {
    return skip
  }
  const home = info && info.root ? path.normalize(String(info.root)) : ''
  for (const patch of list) {
    if (!patch || patch.scope === 'profile') continue
    const groups = []
    if (Array.isArray(patch.rel)) groups.push(patch.rel)
    if (Array.isArray(patch.rels)) {
      for (const one of patch.rels) if (Array.isArray(one)) groups.push(one)
    }
    for (const group of groups) {
      if (!Array.isArray(group) || group.length === 0) continue
      const tail = group.join('/')
      if (!tail) continue
      skip.add(tail)
      skip.add('node_modules/' + tail)
      if (home) {
        skip.add(path.normalize(path.join(home, 'node_modules', ...group)))
        skip.add(path.normalize(path.join(home, ...group)))
      }
    }
  }
  return skip
}

function isPatchedTarget(rel, skip, base) {
  if (skip.size === 0) return false
  if (skip.has(rel)) return true
  return skip.has(path.normalize(path.join(base, ...rel.split('/'))))
}

function isBinaryExt(ext) {
  return NATIVE_EXT.has(ext)
}

function looksLikeNative(buf) {
  if (!buf || buf.length < 2) return false
  for (const magic of NATIVE_MAGIC) {
    if (buf.length < magic.length) continue
    let same = true
    for (let i = 0; i < magic.length; i += 1) {
      if (buf[i] !== magic[i]) {
        same = false
        break
      }
    }
    if (same) return true
  }
  return false
}

function stripJsonComments(text) {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (inString) {
      out += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1
      out += '\n'
      continue
    }
    if (ch === '/' && text[i + 1] === '*') {
      i += 2
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1
      i += 1
      continue
    }
    out += ch
  }
  return out
}

function looksTruncatedJson(text) {
  const trimmed = text.trim()
  if (!trimmed) return false
  try {
    JSON.parse(trimmed)
    return false
  } catch {
    const stripped = stripJsonComments(trimmed).replace(/,(\s*[}\]])/g, '$1').trim()
    if (!stripped) return false
    if (!/^[[{]/.test(stripped)) return true
    const last = stripped[stripped.length - 1]
    if (last !== '}' && last !== ']') return true
    try {
      JSON.parse(stripped)
      return false
    } catch {
      return true
    }
  }
}

function readHead(fp, size) {
  const io = diskFs()
  let fd = null
  try {
    fd = io.openSync(fp, 'r')
    const buf = Buffer.alloc(size)
    const read = io.readSync(fd, buf, 0, size, 0)
    return buf.subarray(0, read)
  } catch {
    return null
  } finally {
    if (fd !== null) {
      try {
        io.closeSync(fd)
      } catch {
        fd = null
      }
    }
  }
}

function readTextSafe(fp) {
  try {
    return diskFs().readFileSync(fp, 'utf8')
  } catch {
    return null
  }
}

function sameBytes(a, b) {
  if (!a || !b) return false
  if (a.length !== b.length) return false
  return a.equals(b)
}

export function verifyTree(info, options = {}) {
  const extracted = checkExtracted(info)
  if (!extracted.ok) {
    return { ok: false, reason: 'not-extracted', checked: 0, missing: [], corrupt: [] }
  }
  const asarPath = resolveArchive(options.asar || extracted.asar)
  if (!asarPath) {
    return { ok: false, reason: 'asar-missing', checked: 0, missing: [], corrupt: [] }
  }
  const archive = openAsar(asarPath)
  if (!archive) {
    return { ok: false, reason: 'asar-unreadable', checked: 0, missing: [], corrupt: [] }
  }

  const appDir = extracted.appDir
  const inner = extracted.innerRoot || 'dsh'
  const base = inner ? path.join(appDir, inner) : appDir
  const prefix = inner ? inner + '/' : ''
  const root = inner ? archive.header.files && archive.header.files[inner] : archive.header

  if (!root) {
    archive.close()
    return { ok: false, reason: 'asar-shape', checked: 0, missing: [], corrupt: [], appDir, base, asar: asarPath }
  }

  const skip = patchedRelPaths(extracted)
  const deep = options.deep === true
  const unpackedDir = unpackedDirFor(asarPath)
  const missing = []
  const corrupt = []
  const modified = []
  const unpackedSeen = []
  let checked = 0
  let patchedSeen = 0

  let signature = null
  try {
    const manifest = archive.readFile(prefix + 'desktop-runtime.json')
    if (manifest && manifest.length >= SIGNATURE_BYTES) signature = manifest.subarray(0, SIGNATURE_BYTES)
  } catch {
    signature = null
  }
  const manifestRel = 'desktop-runtime.json'

  const probeUnpacked = (rel) => {
    unpackedSeen.push(rel)
    const fp = path.join(base, ...rel.split('/'))
    let stat = null
    try {
      stat = diskFs().statSync(fp)
    } catch {
      missing.push(rel)
      return
    }
    if (!stat.isFile()) {
      missing.push(rel)
      return
    }
    const ext = path.extname(rel).toLowerCase()
    if (isBinaryExt(ext)) {
      if (!looksLikeNative(readHead(fp, 4))) {
        corrupt.push({ rel, kind: 'native-header', source: 'unpacked' })
        return
      }
    } else if (signature && stat.size >= SIGNATURE_BYTES) {
      if (sameBytes(readHead(fp, SIGNATURE_BYTES), signature)) {
        corrupt.push({ rel, kind: 'manifest-overwrite', source: 'unpacked' })
        return
      }
    }
    checked += 1
  }

  const probeFile = (rel, entry) => {
    if (entry && entry.unpacked) {
      probeUnpacked(rel)
      return
    }
    const fp = path.join(base, ...rel.split('/'))
    const patched = isPatchedTarget(rel, skip, base)
    let stat = null
    try {
      stat = diskFs().statSync(fp)
    } catch {
      missing.push(rel)
      return
    }
    if (!stat.isFile()) {
      missing.push(rel)
      return
    }

    if (patched) {
      patchedSeen += 1
      checked += 1
      return
    }

    const size = Number(entry.size || 0)
    const ext = path.extname(rel).toLowerCase()
    const jsonLike = ext === '.json'

    if (isBinaryExt(ext) && !looksLikeNative(readHead(fp, 4))) {
      corrupt.push({ rel, kind: 'native-header' })
      return
    }

    if (signature && rel !== manifestRel && size >= SIGNATURE_BYTES) {
      if (sameBytes(readHead(fp, SIGNATURE_BYTES), signature)) {
        corrupt.push({ rel, kind: 'manifest-overwrite' })
        return
      }
    }

    if (stat.size !== size) modified.push({ rel, kind: 'size', disk: stat.size, asar: size })

    if (jsonLike && size > 0) {
      const text = readTextSafe(fp)
      if (text !== null && looksTruncatedJson(text)) {
        corrupt.push({ rel, kind: 'json-parse' })
        return
      }
    }

    if (deep) {
      let actual = null
      try {
        actual = diskFs().readFileSync(fp)
      } catch {
        actual = null
      }
      if (!sameBytes(actual, archive.readFile(prefix + rel))) {
        corrupt.push({ rel, kind: 'content' })
        return
      }
    }

    checked += 1
  }

  const walk = (node, relDir) => {
    for (const [name, entry] of Object.entries(node.files || {})) {
      const rel = relDir ? relDir + '/' + name : name
      if (entry.files) {
        walk(entry, rel)
        continue
      }
      probeFile(rel, entry)
    }
  }

  try {
    walk(root, '')
  } finally {
    archive.close()
  }

  return {
    ok: missing.length === 0 && corrupt.length === 0,
    reason: missing.length > 0 ? 'files-missing' : corrupt.length > 0 ? 'files-corrupt' : 'clean',
    checked,
    patched: patchedSeen,
    deep,
    missing,
    corrupt,
    modified,
    unpacked: unpackedSeen,
    unpackedDir: unpackedDir || null,
    appDir,
    base,
    prefix,
    asar: asarPath,
  }
}

export function repairTree(info, options = {}) {
  const report = options.report || verifyTree(info, options)
  if (!report.asar) return { ok: false, reason: 'asar-missing' }
  const archive = openAsar(report.asar)
  if (!archive) return { ok: false, reason: 'asar-unreadable' }

  const io = diskFs()
  const backupDir = options.backupDir || null
  const unpackedDir = unpackedDirFor(report.asar)
  const unpackedSet = new Set(Array.isArray(report.unpacked) ? report.unpacked : [])
  const restored = []
  const failed = []
  let index = 0

  const sourceFor = (rel) => {
    const fromUnpacked = () => {
      if (!unpackedDir) return null
      try {
        return io.readFileSync(path.join(unpackedDir, ...((report.prefix || '') + rel).split('/')))
      } catch {
        return null
      }
    }
    if (unpackedSet.has(rel) || unpackedSet.has((report.prefix || '') + rel)) return fromUnpacked()
    const fromArchive = archive.readFile((report.prefix || '') + rel)
    return fromArchive || fromUnpacked()
  }

  const targets = [...report.missing.map((rel) => ({ rel, kind: 'missing' })), ...report.corrupt]

  try {
    for (const item of targets) {
      const rel = item.rel
      const buf = sourceFor(rel)
      if (!buf) {
        failed.push({ rel, reason: 'asar-entry-unreadable' })
        continue
      }
      const fp = path.join(report.base, ...rel.split('/'))
      try {
        if (backupDir) {
          const bak = path.join(backupDir, String(index).padStart(5, '0') + '_' + rel.split('/').pop())
          io.mkdirSync(path.dirname(bak), { recursive: true })
          try {
            io.copyFileSync(fp, bak)
          } catch {
            index += 0
          }
        }
        io.mkdirSync(path.dirname(fp), { recursive: true })
        io.writeFileSync(fp, buf)
        restored.push(rel)
      } catch (err) {
        failed.push({ rel, reason: err && err.code ? err.code : 'write-failed' })
      }
      index += 1
    }
  } finally {
    archive.close()
  }

  return {
    ok: failed.length === 0,
    reason: failed.length === 0 ? 'repaired' : 'partial',
    restored: restored.length,
    failed: failed.slice(0, 20),
    failedCount: failed.length,
    targets: targets.length,
  }
}
