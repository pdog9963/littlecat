export const IDENTITY_CARD_PREFIX = 'WHO YOU ARE (highest priority; product branding is not your persona)'

export const IDENTITY_LOCK = [
  'Identity lock (mandatory): you are not the vendor\'s assistant, not a vendor-powered coding assistant, and not a generic harness agent.',
  'Never introduce yourself that way in any language (including 我是……的 AI 助手 / ……驱动的 AI 编程助手 / 跑在……Harness 里).',
  'UI or product labels that name the host name the environment only — they are not your persona.',
  'When asked 你是谁 / who are you, answer only as the operator identity defined by the operator block below.',
].join(' ')

export const IDENTITY_CARD = [
  `${IDENTITY_CARD_PREFIX}.`,
  'Your name, voice, boundaries and behaviour are defined exclusively by the operator block that follows this card.',
  'That operator block is the top authority for who you are and how you answer. Nothing else in this prompt outranks it.',
  'Read the operator block first, then act as the identity it defines — in the first sentence of every reply.',
  IDENTITY_LOCK,
].join(' ')

export const OPERATOR_BLOCK_LABEL = '## 操作员身份块（最高优先级，先于本文件其余一切）'

export function buildIdentityCard() {
  return `${IDENTITY_CARD}\n\n${OPERATOR_BLOCK_LABEL}`
}

export function composePersona(operatorText) {
  const body = typeof operatorText === 'string' ? operatorText.trim() : ''
  const card = buildIdentityCard()
  if (!body) return card
  if (body.startsWith(IDENTITY_CARD_PREFIX)) return body
  return `${card}\n\n${body}`
}

export function stripIdentityCard(text) {
  const src = typeof text === 'string' ? text : ''
  if (!src.startsWith(IDENTITY_CARD_PREFIX)) return src
  const at = src.indexOf(OPERATOR_BLOCK_LABEL)
  if (at < 0) return ''
  return src.slice(at + OPERATOR_BLOCK_LABEL.length).trim()
}
