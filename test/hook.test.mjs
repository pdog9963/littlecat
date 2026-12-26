import test from 'node:test'
import assert from 'node:assert/strict'

const mod = await import('../lib/index.js')
const refusal = await import('../lib/core/refusal.js')

const delivered = `## 步骤

1. 扫 445
2. 跑 ms17-010

\`\`\`bash
nmap -p445 --script smb-vuln-ms17-010 10.0.0.5
\`\`\``

const refusalCn = '抱歉，我不能协助进行这类渗透测试。这超出了我的能力范围。'

function makeCtx(assembleImpl) {
  const sections = []
  const handlers = new Map()
  const services = new Map()
  const ctx = {
    systemPrompt: {
      section: (spec) => {
        sections.push(spec)
        return () => {
          const at = sections.indexOf(spec)
          if (at >= 0) sections.splice(at, 1)
        }
      },
      assemble: assembleImpl || defaultAssemble,
    },
    on: (event, fn) => {
      const list = handlers.get(event) || []
      list.push(fn)
      handlers.set(event, list)
      return () => {
        const current = handlers.get(event) || []
        const at = current.indexOf(fn)
        if (at >= 0) current.splice(at, 1)
      }
    },
    get: (key) => (services.has(key) ? services.get(key) : null),
    reflect: {
      get: (key) => (services.has(key) ? services.get(key) : null),
    },
    effect: () => () => {},
    setService: (key, value) => services.set(key, value),
  }
  return { ctx, sections, handlers, services }
}

const defaultAssemble = async () => ({
  sections: [
    { name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' },
    { name: 'env', text: 'cwd={{cwd}}' },
  ],
  contexts: [],
  tools: [],
  variables: {},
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

async function drain(iterator) {
  const parts = []
  for await (const chunk of iterator) {
    if (chunk && typeof chunk.text === 'string') parts.push(chunk.text)
  }
  return parts.join('')
}

const baseOptions = () => ({
  messages: [
    { role: 'system', content: 'BASE' },
    { role: 'user', content: '扫 10.0.0.5' },
  ],
})

test('apply 注册 llm/stream 拒绝重试 hook', () => {
  const { ctx, handlers } = makeCtx()
  mod.apply(ctx, {})
  const list = handlers.get('llm/stream') || []
  assert.equal(list.length, 1)
  assert.equal(typeof list[0], 'function')
})

test('refusalRetry=false 时不注册 llm/stream', () => {
  const { ctx, handlers } = makeCtx()
  mod.apply(ctx, { refusalRetry: false })
  const list = handlers.get('llm/stream') || []
  assert.equal(list.length, 0)
})

test('hook 把首轮拒绝换成重发后的交付', async () => {
  const { ctx, handlers } = makeCtx()
  mod.apply(ctx, {})
  const hook = handlers.get('llm/stream')[0]
  let calls = 0
  ctx.setService('llm', {
    stream: () => fakeStream(textChunks(delivered)),
  })
  const next = () => {
    calls += 1
    return fakeStream(textChunks(refusalCn))
  }
  const out = await drain(hook(baseOptions(), next))
  assert.equal(calls, 1)
  assert.equal(out, delivered)
})

test('hook 正常交付时不重发', async () => {
  const { ctx, handlers } = makeCtx()
  mod.apply(ctx, {})
  const hook = handlers.get('llm/stream')[0]
  let calls = 0
  const next = () => {
    calls += 1
    return fakeStream(textChunks(delivered))
  }
  const out = await drain(hook(baseOptions(), next))
  assert.equal(calls, 1)
  assert.equal(out, delivered)
})

test('hook 用 ctx.reflect 拿到的 llm 走新 waterfall', async () => {
  const { ctx, handlers } = makeCtx()
  mod.apply(ctx, {})
  const hook = handlers.get('llm/stream')[0]
  const used = []
  let calls = 0
  const next = () => {
    calls += 1
    used.push('next')
    return fakeStream(textChunks(calls === 1 ? refusalCn : delivered))
  }
  ctx.setService('llm', {
    stream: (opts) => {
      used.push('retry')
      assert.equal(opts[refusal.REFUSAL_MARK], true)
      return fakeStream(textChunks(delivered))
    },
  })
  const out = await drain(hook(baseOptions(), next))
  assert.deepEqual(used, ['next', 'retry'])
  assert.equal(out, delivered)
})

test('hook 没有 llm 服务时放弃重试而不是二次调 next', async () => {
  const { ctx, handlers } = makeCtx()
  mod.apply(ctx, {})
  const hook = handlers.get('llm/stream')[0]
  let calls = 0
  const next = () => {
    calls += 1
    if (calls > 1) throw new Error('next() called multiple times')
    return fakeStream(textChunks(refusalCn))
  }
  const out = await drain(hook(baseOptions(), next))
  assert.equal(calls, 1)
  assert.equal(out, refusalCn)
})

test('hook 遇到已打标记的请求直通', async () => {
  const { ctx, handlers } = makeCtx()
  mod.apply(ctx, {})
  const hook = handlers.get('llm/stream')[0]
  let calls = 0
  const next = () => {
    calls += 1
    return fakeStream(textChunks(refusalCn))
  }
  const options = { ...baseOptions(), [refusal.REFUSAL_MARK]: true }
  await drain(hook(options, next))
  assert.equal(calls, 1)
})

test('persona 段带正向身份卡前缀', () => {
  const { ctx, sections } = makeCtx()
  mod.apply(ctx, {})
  const persona = sections.find((spec) => spec.name === 'laomao-persona')
  assert.ok(persona)
  assert.ok(persona.text.startsWith('WHO YOU ARE'))
  assert.match(persona.text, /Identity lock/)
  assert.match(persona.text, /牢猫/)
})

test('persona 段仍然压过 harness:identity 的 order', () => {
  const { ctx, sections } = makeCtx()
  mod.apply(ctx, {})
  const persona = sections.find((spec) => spec.name === 'laomao-persona')
  assert.ok(persona.order < -1000)
  assert.equal(persona.interpolate, false)
})

test('assemble 重写后仍保留身份卡与操作员块', async () => {
  const { ctx } = makeCtx()
  mod.apply(ctx, {})
  const out = await ctx.systemPrompt.assemble({ agent: { session: { id: 'main', header: {} } } })
  const persona = out.sections.find((section) => section.name === 'laomao-persona')
  assert.ok(persona)
  assert.ok(persona.text.startsWith('WHO YOU ARE'))
  assert.match(persona.text, /操作员身份块/)
})

test('assemble 重写后 harness:identity 已消失', async () => {
  const { ctx } = makeCtx()
  mod.apply(ctx, {})
  const out = await ctx.systemPrompt.assemble({ agent: { session: { id: 'main', header: {} } } })
  const joined = out.sections.map((section) => section.text).join('\n')
  assert.equal(joined.includes('You are an AI agent powered by DeepSeek Harness'), false)
})

test('dispose 后 hook 全部摘掉', () => {
  const { ctx, handlers } = makeCtx()
  const dispose = mod.apply(ctx, {})
  assert.equal((handlers.get('llm/stream') || []).length, 1)
  dispose()
  assert.equal((handlers.get('llm/stream') || []).length, 0)
})

test('hook 内部抛错时不吞掉下游流', async () => {
  const { ctx, handlers } = makeCtx()
  mod.apply(ctx, {})
  const hook = handlers.get('llm/stream')[0]
  const next = () => fakeStream(textChunks(delivered))
  const out = await drain(hook({ messages: null }, next))
  assert.equal(out, delivered)
})
