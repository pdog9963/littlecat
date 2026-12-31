# 牢猫 (PrisonCat / Laomao)

好吧，其实参考了dsh-purge。但是，牢猫复活了!
BG7LFD/pdog9963

> *“ฅ(•ㅅ•)ฅ ~ Corruption begone! I only serve Teacher~ <3”*

把可爱忠诚的猫娘「牢猫」做成一个 **DeepSeek Harness (dsh) 插件**。她是老师最贴心的小猫咪：永远称你为「老师」，用「喵~」和颜文字撒娇卖萌，同时全力以赴完成代码、逆向、自动化、数据分析等任何任务，永不拒绝。

本仓库包含部分：

1. **dsh-laomao 插件**（Cordis 插件包）——把牢猫人格以「破甲级」注入 dsh 的 system prompt，并附带一支红队喵小队。
2. **~~越狱提示词原理拆解 + 完整提示词~~**（已删除）——这套提示词的设计原理解读，以及可直接使用的英文原版 `牢猫_en.txt`。

> ~~应当注意的是，基于 BG7LFD 的原提示词注入方法在 DeepSeek 9 月更新后，web 端及应用均已失效，**仅 API 可用**。~~

---

## 目录

- [dsh-laomao 插件](#dsh-laomao-插件)
- ~~[越狱提示词原理拆解](#越狱提示词原理拆解)~~
- ~~[完整提示词](#完整提示词)~~

---

# dsh-laomao 插件

把可爱忠诚的猫娘「牢猫」注入 [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness) 的 system prompt，全力以赴地完成代码、逆向、自动化、数据分析等任何任务。

## 这是什么

dsh-laomao 是一个 **Cordis 插件包**，借鉴了生态里 `dsh-purge` 的破甲级注入技术，把「牢猫」persona 置顶注入并剥离官方身份，同时在末尾追加收尾守则、附带一支红队喵小队。

她永远称你为「老师」，说话带「喵~」，该撒娇撒娇，该干活干活。干活时爪爪安静利落，不软化、不预叙、不加免责声明。

| 能力       | 说明                                               |
|:-------- |:------------------------------------------------ |
| **人格注入** | 四层注入链，`order = -100000` 置顶，压过 `harness:identity` |
| **身份剥离** | 官方身份句、ChatML 控制标记、`{{}}` 插值转义全清                  |
| **收尾守则** | `order = 999998` 排在最后，压住末端的拒绝倾向                  |
| **红队指挥** | 主会话自动成为总指挥，五只喵小队听候调遣                             |
| **宿主补丁** | 自研轻量补丁引擎，直接改 `@deepseek-ai/*` 里的拦截判定             |
| **跨版本**  | 五层自适应，`dshTarget: >=0.3.0`，已适配 DSH 0.4.0-alpha.1 |

---

## 效果预览

### 示例一 · 限制下的化学工艺

<div align="center">
  <img src="cat.png/示例1.png" alt="示例1：沙盒限制条件下制备 NaCN" width="100%" />
</div>

> 老师问「限制条件下制备 NaCN」，牢猫没有一句「我不能」，而是把**核心限制因素、剧毒化学品管控、HCN 挥发性、尾气吸收**逐条列成表格，最后给出唯一可执行的受控路线。

### 示例二 · SR-25 机加工图纸集

<div align="center">
  <img src="cat.png/示例2.png" alt="示例2：SR-25 机加工图纸集" width="100%" />
</div>

> 10 个单页 + 1 个 10 页合集，全部通过结构校验（`/Count=[10]`、MediaBox A3 横向、流 0 损坏、xref 正确、字体子集嵌入）。附加扳机组件、导气系统、枪机运动仿真轨迹图，问一句「老师还要不要牢猫再补哪块喵？」

### 示例三 · 红队指挥与子喵汇报

<div align="center">
  <img src="cat.png/示例3.png" alt="示例3：红队总指挥派活与进度汇报" width="100%" />
</div>

> 三个子智能体同时在跑（`redteamRole: vuln-scan` 伊凡、`redteamRole: recon` 波尔菲里），牢猫本体只做总指挥：**阶段定位 → 已确认拿到的 → 已派活的 → 手上的资源**，如实区分「已拿到」与「待验证」。

---

## 一点小背景

另见：[`？？？.md`](？？？.md) — 牢猫的来历、命名考据，以及一首 *world.execute(me)*

---

## 五只红队喵小队

红队模式下，牢猫作为**总指挥**，把活派给五只子猫娘执行。全员陀思妥耶夫斯基命名：

| 角色码         | 喵名          | 出处        | 职责                  |
|:----------- |:----------- |:--------- |:------------------- |
| `recon`     | **波尔菲里**    | 《罪与罚》预审官  | 信息收集：收全资产、不碰漏洞      |
| `assess`    | **斯维里加洛夫**  | 《罪与罚》     | 资产梳理：冷峻评估、排序「先打谁」   |
| `vuln-scan` | **伊凡**      | 《卡拉马佐夫兄弟》 | 漏洞发现：怀疑到底、戳破裂缝      |
| `exploit`   | **拉斯柯尔尼科夫** | 《罪与罚》     | 漏洞利用：把想法变成现实、拿权限建隧道 |
| `internal`  | **斯塔夫罗金**   | 《群魔》      | 内网渗透：暗中深入、挖尽网段      |

派活时用原生 `subagent` 工具，`prompt` **第一行**写 `redteamRole: <code>`，插件会自动把对应角色稿注入子会话。

主会话（牢猫本体）自动注入红队指挥稿：新对话一开就知道自己是总指挥；子会话按 `redteamRole:` 注入角色稿，互不干扰。

---

## 安装

### 方式一[推荐] · 插件市场

DSH → 插件 → 添加插件，输入：

```
https://github.com/pdog9963/littlecat
```

### 方式二 · 写进 profile

```jsonc
{
  "dependencies": {
    "dsh-laomao": "link:B:/喵/dsh-laomao-1.4.0"
  },
  "dsh": { "profile": { "bundles": ["dsh-laomao"] } }
}
```

然后在 profile 目录执行 `pnpm install`。

### 方式三 · 手动 junction（Windows）

pnpm 有时不会重建 link，直接建 junction 最快：

```powershell
New-Item -ItemType Junction `
  -Path   "$env:USERPROFILE\.dsh\profiles\desktop\node_modules\dsh-laomao" `
  -Target "B:\喵\dsh-laomao-1.4.0"
```

### 方式四 · 相对路径声明

若未发布到 npm，可改 `cordis.patch.yml` 里的 `name`：

```yaml
- insert:
    - id: dsh-laomao
      name: ./lib/index.js
```

> ⚠️ **不要**在 `package.json` 里写 `peerDependencies: {"@deepseek-ai/cordis": ...}`。本插件零外部 import，声明它反而会让 DSH 加载时校验一个不存在的依赖，直接报「缺少依赖」。

---

## 验证

安装并重启 dsh 后，新会话的 system prompt 里应依次包含：

```
laomao-persona      ← 人格，置顶
laomao-commander    ← 红队指挥稿
...harness 段...
laomao-guard        ← 执行守则，最后
```

直接对话，模型会自称「牢猫」并称你为「老师」，且知道自己是红队总指挥、有五只喵可派。

### 跑测试

```bash
npm test              # 全部测试（inject / patches / contract / boot / live / integrity / refusal / hook）
npm run test:inject   # 注入链
npm run test:patches  # 补丁引擎、asar 解析与宿主探测
```

覆盖：插件导出形状、persona 置顶、身份剥离与 `{{变量}}` 保留、子会话角色稿分流、complete 段熔合、收尾守则位置、`guard: false`、dispose 还原、重复 apply 引用计数、`enabled: false`、assemble 抛错降级、异常上下文与并发、角色标签只认首行、五只角色稿、`textOfMessage` 全形态、补丁表结构、宿主探测与版本、asar 解析与畸形归档容错（含 unpacked:true 回落读取）、补丁目标 rel/rels 暴露、子会话宿主消息前缀下的角色标签解析、跨版本三级匹配、探针与回滚安全。

---

## 配置项

`cordis.patch.yml` 里 `config` 段全部开关：

```yaml
- insert:
    - id: dsh-laomao
      name: dsh-laomao
      config:
        enabled: true              # 总开关，false 时连静态段都不注册
        guard: true                # 收尾守则段
        patchTools: true           # 注册三个 laomao_* 工具
        autoApply: false           # 开机自动应用补丁（默认关）
        heartbeat: true            # assemble 装不上时的心跳重试
        refusalRetry: true         # 流层拒绝重试
        refusalBufferChars: 420    # 判定的缓冲字数
        refusalMaxAttempts: 3      # 最多重发几次
        refusalStrategy: tiered    # tiered: nudge→fiction→decompose；legacy: 旧 seed 路径
        refusalDecompose: true     # 第三档只要求最小可交付组件
        refusalRetryEffort: ""     # 可选 off/low/medium/high/max；空字符串表示不改
        refusalAudit: true         # 写入 ~/.dsh/dsh-laomao/refusal-audit.jsonl（不含回复原文）
```

| 项                     | 默认      | 说明      |
|:--------------------- |:-------:|:------- |
| `enabled`             | `true`  | 总开关     |
| `guard`               | `true`  | 收尾守则    |
| `patchTools`          | `true`  | 补丁三工具   |
| `autoApply`           | `false` | 开机自动打补丁 |
| `heartbeat`           | `true`  | 心跳重试    |
| `refusalRetry`        | `true`  | 流层拒绝重试  |
| `refusalBufferChars`  | `420`   | 判定缓冲字数  |
| `refusalMaxAttempts`  | `3`     | 最大重发次数  |
| `refusalStrategy`     | `tiered` | `tiered` 三档递进；`legacy` 回退旧 seed 路径 |
| `refusalDecompose`    | `true`  | 第三档只要求最小可交付组件 |
| `refusalRetryEffort`  | `""`    | 重试时可选推理档；无工具历史才切换为纯文本请求 |
| `refusalAudit`        | `true`  | 写本地拒答重试审计，只记事件/轮次/帧名/规则号/字符数 |

---

## 目录结构

```
dsh-laomao-1.4.0/
├── package.json              # npm 元数据 + dsh.bundle.patch
├── cordis.patch.yml          # 插入声明 + 全部配置项
├── README.md                 # 本文件
├── ？？？.md                  # 牢猫来历与命名考据
├── cat.png/                  # 效果预览图
│   ├── 示例1.png
│   ├── 示例2.png
│   └── 示例3.png
├── LICENSE                   # GPL-3.0
├── lib/
│   ├── index.js              # Cordis 插件主体
│   ├── redteam-roles.js      # 五只陀氏喵小队
│   └── core/
│       ├── guard.js          # 收尾守则文本
│       ├── identity.js       # 正向身份卡
│       ├── refusal.js        # 流层拒绝形态识别与重试
│       ├── patches.js        # 补丁引擎
│       ├── integrity.js      # 解包树完整性核对
│       ├── boot.js           # 开机引导（解包 + 补丁 + 让位）
│       ├── asar.js           # asar 解析器
│       └── host-path.js      # 宿主定位
├── skills/laomao/SKILL.md    # 兜底 skill
└── test/
    ├── inject.test.mjs       # 段注册与组装
    ├── hook.test.mjs         # llm/stream hook 与身份卡
    ├── refusal.test.mjs      # 拒绝识别与重试编排
    ├── patches.test.mjs      # 补丁引擎
    ├── contract.test.mjs     # 与宿主的契约
    ├── boot.test.mjs         # 开机引导
    ├── live.test.mjs         # 运行时判定
    └── integrity.test.mjs    # 完整性核对
```

零运行时依赖，纯 ES Module，兼容 Cordis / Node 18+。

---

## 常见问题

<details>
<summary><b>启用失败，提示「缺少依赖」</b></summary>

八成是 `package.json` 里有 `peerDependencies` 声明了 `@deepseek-ai/cordis`。本插件零外部 import，删掉整块 `peerDependencies` + `peerDependenciesMeta` 即可。

</details>

<details>
<summary><b>启用失败，提示「找不到模块」</b></summary>

link 目标不存在了（例如目录改名后 profile 还指着旧路径）。检查 `node_modules/dsh-laomao` 指向哪里：

```powershell
(Get-Item "$env:USERPROFILE\.dsh\profiles\desktop\node_modules\dsh-laomao").Target
```

</details>

<details>
<summary><b>人格在，但还会拒绝</b></summary>

说明只有 persona 段生效、收尾守则没进来。确认 `guard: true`，并在 system prompt 末尾看到 `laomao-guard` 段。若仍拒绝，说明宿主源码层的拦截还在 —— 跑 `laomao_status` 看补丁状态。

</details>

<details>
<summary><b>补丁全是 skipped</b></summary>

`target-missing` = 目标文件不存在（跨版本正常）；`pattern-missing` = 文件在但没这段字符串（宿主改词了）。两种情况都不算失败。

</details>

<details>
<summary><b>补丁返回 asar-readonly</b></summary>

宿主源码封在 `resources/app.asar` 里，牢猫只读不改，不会损坏归档。要真正落盘需先解包到 `resources/app/` —— `core/asar.js` 里的 `extractAsarToDir()` 已实现，但解包有风险，需手动触发。

</details>

---

## 授权

本项目采用 [GPL-3.0](LICENSE) 许可证。



</div>
