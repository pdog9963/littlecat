import test from 'node:test'
import assert from 'node:assert/strict'

import * as live from '../lib/core/live.js'

test('live state always answers with a usable shape', () => {
  const state = live.describeLive()
  for (const key of ['live', 'patched', 'shadowed', 'root', 'appDir', 'asar', 'shadowPath', 'note']) {
    assert.ok(key in state, `missing ${key}`)
  }
  assert.equal(typeof state.shadowed, 'boolean')
  assert.equal(typeof state.note, 'string')
  assert.ok(['asar', 'extracted', 'none'].includes(state.live))
  assert.ok(['asar', 'extracted', 'none'].includes(state.patched))
})

test('shadowed is exactly the case where asar and extracted dir coexist', () => {
  const state = live.describeLive()
  if (state.shadowed) {
    assert.equal(state.live, 'asar')
    assert.equal(state.patched, 'extracted')
    assert.ok(state.asar && state.shadowPath)
    assert.equal(state.shadowPath, live.shadowPathFor(state.asar))
  } else {
    assert.notEqual(state.live === 'asar' && state.patched === 'extracted', true)
  }
})

test('shadow path sits beside the archive and keeps the original recoverable', () => {
  const asar = 'C:/x/resources/app.asar'
  const shadow = live.shadowPathFor(asar)
  assert.equal(shadow, 'C:/x/resources/app.asar.dsh-laomao-shadow')
  assert.equal(shadow.slice(0, -'.dsh-laomao-shadow'.length), asar)
})

test('dry run never moves the archive', () => {
  const before = live.describeLive()
  const outcome = live.asarYields({ dryRun: true })
  const after = live.describeLive()
  assert.equal(after.asar, before.asar)
  assert.equal(after.shadowed, before.shadowed)
  if (!before.shadowed) {
    assert.equal(outcome.ok, true)
    assert.equal(outcome.reason, 'not-shadowed')
  } else {
    assert.equal(outcome.ok, false)
    assert.equal(outcome.reason, 'needs-yield')
  }
})

test('prestart script is written where the state dir lives', () => {
  const outcome = live.writePrestartScript()
  assert.equal(outcome.ok, true)
  assert.match(outcome.path, /prestart\.cmd$/)
})

test('restore is safe when nothing was yielded', () => {
  const state = live.describeLive()
  if (state.live === 'extracted') return
  const outcome = live.asarRestore()
  assert.equal(typeof outcome.ok, 'boolean')
  if (state.shadowed) {
    assert.equal(outcome.ok, false)
    assert.equal(outcome.reason, 'nothing-to-restore')
  }
})
