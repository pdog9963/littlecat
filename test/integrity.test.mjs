import test from 'node:test'
import assert from 'node:assert/strict'

import * as integrity from '../lib/core/integrity.js'

const report = integrity.verifyTree()

test('verifyTree answers with a complete shape even without a host', () => {
  for (const key of ['ok', 'reason', 'checked', 'missing', 'corrupt']) {
    assert.ok(key in report, `missing ${key}`)
  }
  assert.equal(typeof report.ok, 'boolean')
  assert.ok(Array.isArray(report.missing))
  assert.ok(Array.isArray(report.corrupt))
})

test('verifyTree states why it could not check', () => {
  if (!report.ok) {
    assert.ok(
      ['not-extracted', 'asar-missing', 'asar-unreadable', 'asar-shape', 'files-missing', 'files-corrupt'].includes(
        report.reason,
      ),
    )
  }
})

test('a clean tree reports every file it inspected', () => {
  if (report.ok) {
    assert.equal(report.reason, 'clean')
    assert.ok(report.checked > 0, 'must have inspected real files')
    assert.equal(report.missing.length, 0)
    assert.equal(report.corrupt.length, 0)
  }
})

test('corrupt entries always name the file and the failure kind', () => {
  const kinds = ['size', 'json-parse', 'native-header', 'manifest-overwrite', 'content']
  for (const item of report.corrupt) {
    assert.equal(typeof item.rel, 'string')
    assert.ok(item.rel.length > 0)
    assert.ok(kinds.includes(item.kind), `unexpected kind ${item.kind}`)
  }
})

test('verifyTree reports the archive it compared against', () => {
  if (report.reason === 'not-extracted') return
  if (report.asar) {
    assert.equal(typeof report.asar, 'string')
    assert.ok(report.asar.toLowerCase().includes('asar'))
  }
})

test('verifyTree separates innocuous size drift from real corruption', () => {
  if (report.reason === 'not-extracted') return
  assert.ok(Array.isArray(report.modified), 'modified must be an array')
  assert.ok(Array.isArray(report.unpacked), 'unpacked must be an array')
  assert.equal(typeof report.patched, 'number')
  for (const item of report.modified) {
    assert.equal(typeof item.rel, 'string')
    assert.notEqual(item.kind, 'native-header')
  }
})

test('a deep verification still returns the same shape', () => {
  const deep = integrity.verifyTree(undefined, { deep: true })
  for (const key of ['ok', 'reason', 'checked', 'missing', 'corrupt']) {
    assert.ok(key in deep, `missing ${key}`)
  }
  assert.equal(deep.deep, true)
})

test('repair without a readable archive refuses instead of writing', () => {
  const outcome = integrity.repairTree(undefined, { report: { asar: null } })
  assert.equal(outcome.ok, false)
  assert.equal(outcome.reason, 'asar-missing')
})

test('repair reports nothing to do on a clean tree', () => {
  if (!report.ok) return
  const outcome = integrity.repairTree(undefined, { report })
  assert.equal(outcome.ok, true)
  assert.equal(outcome.targets, 0)
  assert.equal(outcome.restored, 0)
})
