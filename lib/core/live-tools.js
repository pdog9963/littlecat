export const LIVE_TOOLS = [
  {
    name: 'laomao_live',
    description: '查看运行时真实加载的是哪份代码：app.asar 还是 resources/app 目录，补丁是否被遮蔽。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    keys: ['live', 'patched', 'shadowed', 'root', 'appDir', 'asar', 'shadowPath', 'note'],
  },
  {
    name: 'laomao_yield',
    description: '让 app.asar 让位给已解包的 resources/app 目录：把 app.asar 改名成 .dsh-laomao-shadow。DSH 运行时该文件被占用，需要先完全退出 DSH 才能成功。',
    parameters: {
      type: 'object',
      properties: {
        dryRun: { type: 'boolean', description: 'true 时只检查能否让位，不真的改名' },
        prestart: { type: 'boolean', description: 'true 时额外生成 prestart.cmd，退出 DSH 后双击即可完成让位' },
      },
      additionalProperties: false,
    },
    keys: ['ok', 'reason', 'restartRequired', 'asar', 'movedTo', 'prestartScript', 'message'],
  },
  {
    name: 'laomao_restore',
    description: '把 app.asar 从 .dsh-laomao-shadow 还原回原名，撤销让位。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    keys: ['ok', 'reason', 'asar', 'message'],
  },
]

export function renderLiveResult(result) {
  const lines = []
  if (result && typeof result === 'object') {
    for (const [key, value] of Object.entries(result)) {
      if (value === null || value === undefined || value === '') continue
      lines.push(`${key}: ${typeof value === 'object' ? JSON.stringify(value) : value}`)
    }
  }
  if (lines.length === 0) lines.push('（无输出）')
  return lines
}
