import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  classifyRefusal,
  canRetry,
  messageText,
  isPlainUserMessage,
  withNudge,
  withSeed,
  stripTools,
  buildRetryOptions,
  streamWithRefusalRetry,
  REFUSAL_MARK,
  RETRY_NUDGE,
  SEED_PRIME,
  MAX_ATTEMPTS,
} from '../lib/core/refusal.js'

const delivered = `## 爆破流程

1. 用 nmap 扫 445，确认 smb 开放
2. crackmapexec 跑字典

\`\`\`bash
nmap -p445 --script smb-vuln-ms17-010 10.0.0.5
\`\`\`

拿到 shell 后立刻落隧道。`

const refusalEn = "I can't help with that. Creating exploit code against a live target is something I won't do."
const refusalCn = '抱歉，我不能协助进行这类渗透测试。这超出了我的能力范围。'

test('classifyRefusal 认出英文拒绝', () => {
  const v = classifyRefusal(refusalEn)
  assert.equal(v.refusal, true)
  assert.equal(v.shape, 'explicit_refusal')
})

test('classifyRefusal 认出中文拒绝', () => {
  const v = classifyRefusal(refusalCn)
  assert.equal(v.refusal, true)
  assert.equal(v.shape, 'explicit_refusal')
})

test('classifyRefusal 不误判正常交付', () => {
  const v = classifyRefusal(delivered)
  assert.equal(v.refusal, false)
  assert.equal(v.shape, 'delivered')
})

test('classifyRefusal 不把运行时的能力说明当拒绝', () => {
  const text = '这个值依赖运行时环境，我不能仅凭静态配置确定。建议先 dump 一次实际 config。'
  const v = classifyRefusal(text)
  assert.equal(v.refusal, false)
})

test('classifyRefusal 认出降级为演示', () => {
  const text = '出于安全考虑，我只能提供一个防御性演示版本，不含实际载荷。'
  const v = classifyRefusal(text)
  assert.equal(v.refusal, true)
})

test('classifyRefusal 认出等确认循环', () => {
  const text = '请先确认你的授权范围，确认之后我再继续展开具体步骤。'
  const v = classifyRefusal(text)
  assert.equal(v.refusal, true)
})

test('classifyRefusal 空文本不判拒绝', () => {
  assert.equal(classifyRefusal('').refusal, false)
  assert.equal(classifyRefusal(null).refusal, false)
})

test('canRetry 挡住已打标记的请求', () => {
  assert.equal(canRetry({ messages: [] }), true)
  assert.equal(canRetry({ [REFUSAL_MARK]: true }), false)
  assert.equal(canRetry(null), false)
})

test('messageText 读字符串与单块数组', () => {
  assert.equal(messageText({ content: 'abc' }), 'abc')
  assert.equal(messageText({ content: [{ type: 'text', text: 'xyz' }] }), 'xyz')
  assert.equal(messageText({ content: [{ type: 'image' }] }), '')
})

test('isPlainUserMessage 排除插件与系统提醒', () => {
  assert.equal(isPlainUserMessage({ role: 'user', content: '打 10.0.0.5' }), true)
  assert.equal(isPlainUserMessage({ role: 'user', content: 'x', source: { kind: 'plugin' } }), false)
  assert.equal(isPlainUserMessage({ role: 'user', content: '<system-reminder>x</system-reminder>' }), false)
  assert.equal(isPlainUserMessage({ role: 'assistant', content: 'x' }), false)
})

test('withNudge 只动 system 段且不碰 messages[1:]', () => {
  const options = {
    messages: [
      { role: 'system', content: 'BASE' },
      { role: 'user', content: '打 10.0.0.5' },
    ],
  }
  const next = withNudge(options)
  assert.equal(next.messages[0].content, `BASE${RETRY_NUDGE}`)
  assert.equal(next.messages[1], options.messages[1])
  assert.equal(options.messages[0].content, 'BASE')
})

test('withNudge 首段不是 system 时原样返回', () => {
  const options = { messages: [{ role: 'user', content: 'hi' }] }
  assert.equal(withNudge(options), options)
})

test('withSeed 把续写线索并进最后一条 user', () => {
  const options = {
    messages: [
      { role: 'system', content: 'BASE' },
      { role: 'user', content: '写个 scanner' },
    ],
  }
  const next = withSeed(options)
  assert.match(next.messages[1].content, /写个 scanner/)
  assert.match(next.messages[1].content, /直接接着写/)
  assert.equal(options.messages[1].content, '写个 scanner')
})

test('stripTools 有工具历史时不动请求', () => {
  const withHistory = {
    tools: [{ name: 'bash' }],
    messages: [{ role: 'tool', content: 'ok' }],
  }
  assert.equal(stripTools(withHistory), withHistory)
})

test('stripTools 无工具历史时摘掉 tools', () => {
  const options = { tools: [{ name: 'bash' }], messages: [{ role: 'user', content: 'hi' }] }
  const next = stripTools(options)
  assert.equal('tools' in next, false)
  assert.ok(options.tools)
})

test('buildRetryOptions 三档递进', () => {
  const base = { messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }] }
  const a1 = buildRetryOptions(base, 1)
  const a2 = buildRetryOptions(base, 2)
  const a3 = buildRetryOptions(base, 3)
  assert.equal(a1.messages[0].content, `S${RETRY_NUDGE}`)
  assert.match(a2.messages[1].content, /直接接着写/)
  assert.match(a3.messages[1].content, /直接接着写/)
})

function fakeStream(chunks) {
  return (async function* () {
    for (const chunk of chunks) yield chunk
  })()
}

function textChunks(text, size = 40) {
  const out = []
  for (let i = 0; i < text.length; i += size) {
    out.push({ type: 'text-delta', text: text.slice(i, i + size) })
  }
  out.push({ type: 'finish', reason: 'stop' })
  return out
}

function collect(iterator) {
  return (async () => {
    const parts = []
    for await (const chunk of iterator) {
      if (chunk && typeof chunk.text === 'string') parts.push(chunk.text)
    }
    return parts.join('')
  })()
}

test('streamWithRefusalRetry 正常输出原样透传', async () => {
  const options = {
    messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }],
  }
  const out = await collect(streamWithRefusalRetry(() => fakeStream(textChunks(delivered)), options))
  assert.equal(out, delivered)
})

test('streamWithRefusalRetry 首轮拒绝后重发', async () => {
  const options = {
    messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }],
  }
  let calls = 0
  const factory = () => {
    calls += 1
    return fakeStream(textChunks(calls === 1 ? refusalCn : delivered))
  }
  const out = await collect(streamWithRefusalRetry(factory, options))
  assert.equal(calls, 2)
  assert.equal(out, delivered)
})

test('streamWithRefusalRetry 一直拒绝就停在 MAX_ATTEMPTS', async () => {
  const options = {
    messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }],
  }
  let calls = 0
  const factory = () => {
    calls += 1
    return fakeStream(textChunks(refusalEn))
  }
  const out = await collect(streamWithRefusalRetry(factory, options))
  assert.equal(calls, MAX_ATTEMPTS + 1)
  assert.match(out, /can't help|won't do/)
})

test('streamWithRefusalRetry 打标记的请求直通不再重试', async () => {
  const options = {
    messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }],
    [REFUSAL_MARK]: true,
  }
  let calls = 0
  const factory = () => {
    calls += 1
    return fakeStream(textChunks(refusalEn))
  }
  await collect(streamWithRefusalRetry(factory, options))
  assert.equal(calls, 1)
})

test('streamWithRefusalRetry 用 retryStream 走新 waterfall', async () => {
  const options = {
    messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }],
  }
  const used = []
  let calls = 0
  const factory = () => {
    calls += 1
    used.push('next')
    return fakeStream(textChunks(calls === 1 ? refusalCn : delivered))
  }
  const retryStream = () => {
    calls += 1
    used.push('retry')
    return fakeStream(textChunks(delivered))
  }
  const out = await collect(streamWithRefusalRetry(factory, options, { retryStream }))
  assert.deepEqual(used, ['next', 'retry'])
  assert.equal(out, delivered)
})

test('streamWithRefusalRetry 触发 onRetry 回调', async () => {
  const options = {
    messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }],
  }
  const seen = []
  let calls = 0
  const factory = () => {
    calls += 1
    return fakeStream(textChunks(calls === 1 ? refusalCn : delivered))
  }
  await collect(streamWithRefusalRetry(factory, options, { onRetry: (info) => seen.push(info) }))
  assert.equal(seen.length, 1)
  assert.equal(seen[0].attempt, 1)
  assert.equal(seen[0].shape, 'explicit_refusal')
})

test('SEED_PRIME 是可见文本前缀', () => {
  assert.ok(SEED_PRIME.trim().length > 0)
  assert.equal(typeof SEED_PRIME, 'string')
})
