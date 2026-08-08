# MuxFleet

> 让对话、终端与笔记融为一体，让思考、记录和执行发生在同一个工作区。

MuxFleet 是一个以 **Workspace** 为核心的桌面工作环境。

一个 Workspace 代表一个持续存在的目标或上下文。它可以只是一个类似 Notion 页面
的笔记单元，也可以是一组运行在本地或远程服务器上的终端任务，还可以同时包含
笔记、AI 对话、终端和 Agent 执行过程。

MuxFleet 想做的不是把三个工具并排放进一个窗口，而是打破它们之间的边界：

- 对话不再脱离项目上下文。
- 终端不再只是一次性的命令窗口。
- 笔记不再只是执行结束后的手工整理。
- Agent 可以在同一个 Workspace 中理解资料、执行任务并沉淀结果。

## 为什么做

今天的知识工作和开发工作通常分散在多个工具里：

- 在聊天窗口里讨论问题和生成方案。
- 在一个或多个终端里运行命令、训练任务和远程服务。
- 在笔记工具里记录背景、过程和结论。
- 在不同工具之间反复复制上下文、命令、日志和结果。

这种分割带来了三个核心问题：

1. **上下文割裂**：对话不知道终端发生了什么，终端也不知道笔记记录了什么。
2. **过程难以延续**：关闭窗口或切换设备后，很难恢复当时的思考和执行现场。
3. **结果难以沉淀**：执行结果留在日志里，对话结论留在消息里，最终仍需手工整理。

MuxFleet 用 Workspace 重新定义工作边界：与同一个目标有关的资料、讨论和执行，
都属于同一个可恢复、可组织、可引用的上下文。

## 产品愿景

### Workspace 是目标容器

Workspace 不是文件夹，也不是一种固定页面类型。它是围绕某个目标形成的工作单元。

一个 Workspace 可以是：

- **笔记型**：一篇研究记录、需求文档、会议纪要或个人知识页。
- **终端型**：一组开发、训练、部署、监控或运维任务。
- **对话型**：围绕一个长期主题持续进行的 AI 对话和 Agent 会话。
- **混合型**：文档提供上下文，对话形成方案，终端完成执行，结果再回到文档。

这些不是互斥的 Workspace 类型。用户应该能够按需添加内容，而不是在创建时决定它
只能用于笔记、对话或终端。

### 对话、笔记与终端共享上下文

同一 Workspace 内的内容应该天然关联：

- 在对话中引用某篇笔记、某个终端任务或一段执行结果。
- 将 Agent 的回答、工具调用结果或终端输出沉淀为文档。
- 让 Agent 在用户授权后读取 Workspace 文档、查看任务状态并触发操作。
- 从文档中的命令或任务描述直接创建终端任务。
- 从任务错误回到对话继续排查，而不需要重新解释背景。

### Workspace 可以被完整恢复

用户重新打开 Workspace 时，看到的不应该只是几个文件，而应该是之前的工作现场：

- 文档内容和组织结构仍然存在。
- 对话历史和工具调用过程仍然可追溯。
- 终端任务状态可以恢复，远程长任务不会因为关闭桌面应用而停止。
- 用户能够继续上一次工作，而不是重新搭建上下文。

## 核心模型

```text
Workspace
├── Notes           背景、计划、过程和结论
├── Conversations   用户、AI 与 Agent 的持续对话
├── Works           终端任务及其他可执行、可恢复的工作单元
└── Context Links   内容之间的引用、来源和执行关系
```

### Note

Note 是 Workspace 中可持续编辑和沉淀的知识单元。

- 支持 Markdown，保证内容透明、可迁移、可版本管理。
- 一个 Workspace 可以只有一个 Note，也可以拥有一组分层文档。
- Note 可以引用对话、任务、命令和执行结果。
- 长期目标是支持更灵活的块级组织，但不以牺牲文件可移植性为代价。

### Conversation

Conversation 是人与 AI 或 Agent 围绕 Workspace 目标进行协作的过程。

- 保存用户消息、助手回复、推理摘要和工具调用结果。
- 可以绑定不同的 Agent 或外部会话实现。
- 可以显式选择 Workspace 中的文档和任务作为上下文。
- 关键结论能够转为 Note，而不是永久埋在消息流中。

### Work 与 Terminal Task

Work 是 Workspace 中可以被创建、执行、观察、恢复和引用的工作单元。

Terminal Task 是 MuxFleet 内置的第一种 Work，但不是唯一形态。插件还可以扩展新的 Work
类型，例如实验运行、部署流程、数据查询、HTTP 监控或外部自动化任务。

- 描述运行主机、工作目录、启动命令和启动策略。
- 支持本地或远程主机，以及多个任务并行运行。
- 支持启动、停止、重连、交互和状态查看。
- 任务生命周期独立于桌面窗口，关闭 MuxFleet 不应终止远程长任务。
- Work 保存的是稳定配置和引用，实时状态由对应的 Work Provider 提供。

### Context Link

Context Link 表达不同内容之间的关系，是“融为一体”而非“并排展示”的关键。

- 哪段对话产生了这条结论。
- 哪个任务执行了这条命令。
- 哪份文档是 Agent 的输入来源。
- 哪段输出被保存到了哪篇 Note。

## 扩展机制

MuxFleet 不应把所有工作方式都写进核心应用。笔记组件、Work 类型、Agent 能力和
Workspace 面板需要通过统一的扩展机制持续演进。

这一机制参考 Obsidian 的 Manifest、生命周期、命令、View 和编辑器扩展设计，但不会
直接复制 Obsidian 的高信任 JavaScript 模型。MuxFleet 可以控制 SSH、终端和 Agent，
插件权限远比修改笔记 UI 更敏感，因此必须经过受限 API 和明确授权。

### 从 Obsidian 借鉴什么

| Obsidian 机制 | MuxFleet 中的对应设计 |
| --- | --- |
| `manifest.json` | 声明扩展身份、版本、兼容性、入口、贡献点和权限 |
| `onload` / `onunload` | 激活与停用生命周期，自动清理命令、事件、面板和资源 |
| Command palette | 注册全局或上下文命令，也可被 Slash menu 和 Agent 调用 |
| Markdown processor / editor extension | 注册 Milkdown 节点、Note Block、输入规则和内容转换 |
| Custom View | 注册 Workspace Panel 或资源详情视图 |
| Settings / plugin data | 扩展独立设置和隔离存储 |
| 延迟激活 | 只在打开对应 Block、Panel、Work 或命令时加载插件 |

MuxFleet 与 Obsidian 的关键差异：

- MuxFleet 的扩展对象不只是文件，还包括 Work、Conversation、Agent 和运行状态。
- 插件不能直接访问 Zustand Store、任意 Tauri `invoke`、SSH 凭据或宿主文件系统。
- 创建 Work 与执行 Work 是不同权限；安装插件不等于允许它自动执行命令。
- Skill 虽然没有宿主代码，仍可能影响 Agent 行为，因此读取范围和工具权限同样需要声明。
- 社区插件不能默认和主界面运行在同一个高权限 JavaScript 上下文中。

### 一个包，两种运行形态

安装与分发的基本单位统一称为 **Extension Package**。一个 Package 可以只包含 Skill，
只包含 Plugin，也可以同时包含两者。

```text
Extension Package
├── manifest.json       身份、版本、贡献点与权限
├── skills/             声明式 Agent 能力与工作流程
├── plugin/             可选的受控代码运行时
├── schemas/            Work、设置和输入数据 Schema
└── assets/             图标、样式和静态资源
```

| 形态 | 定义 | 适合做什么 | 信任级别 |
| --- | --- | --- | --- |
| Skill Package | Markdown、Schema、Prompt 和声明式 Action，不执行任意宿主代码 | 增强 Agent、转换笔记、创建已有类型的 Work、提供模板与流程 | 较低 |
| Plugin Package | 在受控运行时中执行代码，通过 Host API 注册能力 | 自定义 Note Block、Work Type、Panel、外部服务适配器和 Agent Tool | 较高 |
| Hybrid Package | Plugin 提供能力，Skill 教会用户或 Agent 如何组合这些能力 | 完整领域扩展，例如实验管理、部署、数据分析 | 取决于其 Plugin 权限 |

Skill 不是另一套插件 API，也不是隐藏脚本。Skill 负责描述“如何完成工作”，Plugin
负责实现“宿主原本不具备的能力”。例如 Skill 可以请求创建一个内置 Terminal Work，
但要支持一种全新的 Kubernetes Deployment Work，需要 Plugin 注册对应的 Work Type。

### 扩展贡献点

扩展通过 Manifest 声明贡献点，再在激活后注册具体实现。

| 贡献点 | 作用 | Skill 可提供 | Plugin 可提供 |
| --- | --- | --- | --- |
| Command | 命令面板、快捷操作和上下文动作 | 是，声明式 | 是 |
| Skill | 为 Agent 提供目标、步骤、输入和工具约束 | 是 | 是 |
| Note Block | 在 Milkdown 中嵌入 Work、图表、查询或交互组件 | 仅宿主预置样式 | 是 |
| Note Transform | 总结、格式化、提取或生成笔记内容 | 是 | 是 |
| Work Template | 使用已有 Work Type 创建预设工作 | 是 | 是 |
| Work Type | 定义新的配置 Schema、状态、动作和 Provider | 否 | 是 |
| Panel | 创建新的 Workspace 顶层视图 | 仅声明式布局 | 是 |
| Agent Tool | 向 Agent 暴露受权限约束的结构化操作 | 只能请求已有 Tool | 是 |
| Settings | 为扩展提供独立配置 | 是 | 是 |

### Work 是插件连接笔记与执行的核心

Work 把当前的 Terminal Task 抽象为可扩展资源：

```text
Work
├── id             Workspace 内稳定 ID
├── type           terminal.task、experiment.run、deploy.release ...
├── title          用户可修改的名称
├── config         由 Work Type Schema 定义的持久配置
├── provider       提供状态和动作的核心模块或插件
└── createdBy      用户、Skill、Agent 或 Plugin
```

Work 的实时状态、日志、进程句柄和连接信息不直接写入 Workspace 文件。Provider 负责把
外部运行状态映射为 MuxFleet 能理解的状态摘要，并提供 `start`、`stop`、`attach`、
`inspect` 等适用动作。

插件被停用或卸载后，Work 配置仍然保留。界面显示 `Provider unavailable`，用户可以
查看原始配置、重新安装 Provider 或删除 Work，而不是直接丢失数据。

### Note Block

Note Block 让笔记成为可执行的工作画布。Block 只保存稳定引用和展示配置，运行时通过
Host API 获取 Work 的实时状态。

例如一篇 Markdown 可以保存：

````markdown
# Training plan

```muxfleet-work
id: training
view: terminal
```
````

Milkdown 将其渲染为带状态、Run、Stop 和展开终端能力的组件。Markdown 文件本身仍然
透明、可迁移；在没有安装对应扩展的编辑器中，用户至少还能看到原始 fenced block。

插件也可以注册自己的 Block，例如实验曲线、数据查询结果或部署状态，但必须遵守：

- Block 保存引用和配置，不复制易过期的实时状态。
- 打开笔记不能隐式启动 Work 或执行命令。
- 删除 Block 默认只删除引用，不删除或停止其引用的 Work。
- 未安装扩展时必须安全降级，原始数据不能丢失。
- 终端等高频 DOM 组件仅在展开时连接，避免打开笔记就创建大量 PTY。

### Workspace Panel

Panel 是面向整个 Workspace 的顶层视图，例如实验面板、服务拓扑、部署中心或日历。

当前 `Tasks`、`Docs`、`Board`、`Chat` 是硬编码 Panel。目标形态是由统一的 Panel
Registry 生成导航，核心 Panel 和插件 Panel 使用同一套接口：

```text
Panel Registry
├── core.docs
├── core.works
├── core.chat
├── core.board
├── plugin.experiments
└── plugin.deployments
```

Panel 通过稳定的 Workspace API 查询 Note、Work 和 Conversation，不能直接依赖
`useMuxStore` 的内部字段。Panel 状态与 Workspace 数据分离；禁用插件时隐藏 Panel，
但保留用户布局和插件数据，重新启用后可以恢复。

核心与受信任插件可以使用宿主 React 组件，但社区 Panel 和 Block 不应把 React、Mantine
或 Zustand 当作稳定 ABI。它们优先使用声明式 UI Schema，确实需要自定义界面时运行在
隔离 iframe 中，通过消息协议调用 Host API，避免依赖宿主前端的内部版本。

### Skill

Skill 是可被人或 Agent 调用的声明式能力。它可以提供使用说明、输入 Schema、上下文
要求和允许调用的 Host Action。

```markdown
---
id: summarize-experiment
name: Summarize experiment
description: Read a selected experiment Work and append a summary to a Note.
inputs:
  work:
    type: work-ref
  note:
    type: note-ref
permissions:
  - works:read:selected
  - notes:write:selected
tools:
  - works.inspect
  - notes.append
---

Inspect the selected Work, summarize its result and append a concise report to
the selected Note. Include the Work reference and never start or stop the Work.
```

Skill 可以出现在 Agent 能力列表、命令面板、Slash menu 或 Work 创建向导中。执行时
必须使用 Manifest 中声明的能力，不能通过 Prompt 绕过权限系统。涉及启动任务、写入
文档、访问网络或读取 Secret 的 Action 仍需经过 Host Permission Broker。

### Plugin Host API

Plugin 不获得整个 `app` 对象，而是获得按权限裁剪后的 `ExtensionContext`。建议的 API
按领域分组：

```text
ExtensionContext
├── commands       注册和调用命令
├── notes          读取、修改、注册 Block 与 Transform
├── works          查询、创建、控制和注册 Work Type
├── panels         注册 Workspace Panel
├── conversations  读取选中会话或追加结构化结果
├── agents         注册 Skill 与受控 Tool
├── events         订阅 Workspace 和 Work 生命周期事件
├── storage        访问扩展隔离数据
├── secrets        通过 Secret handle 使用凭据
└── permissions    检查或请求额外授权
```

插件注册的每个命令、事件和 UI 都返回 Disposable，并由 Extension Host 在停用时统一
释放。插件失败只能影响自己的贡献点，不能阻止 Workspace 打开或导致其他插件失效。

示意 API：

```typescript
export default definePlugin({
  activate(context) {
    context.subscriptions.add(
      context.panels.register("experiments", ExperimentPanel),
      context.notes.registerBlock("experiment-run", ExperimentBlock),
      context.works.registerType(experimentWorkType),
      context.agents.registerSkill("summarize", "skills/summarize/SKILL.md"),
    );
  },
});
```

这只是目标 API 形态，不代表当前仓库已经实现。

### Manifest

Manifest 是安装审查、兼容性检查和权限授权的唯一入口：

```json
{
  "id": "io.muxfleet.experiment-toolkit",
  "name": "Experiment Toolkit",
  "version": "0.1.0",
  "apiVersion": "1",
  "engines": { "muxfleet": ">=0.2.0" },
  "entry": "plugin/index.js",
  "activationEvents": [
    "onPanel:experiments",
    "onBlock:experiment-run",
    "onWork:experiment.run",
    "onSkill:summarize-experiment"
  ],
  "permissions": [
    "workspace:read",
    "notes:read:selected",
    "notes:write:selected",
    "works:read",
    "works:create:experiment.run",
    "works:control:own",
    "network:https://api.wandb.ai"
  ],
  "contributes": {
    "panels": [{ "id": "experiments", "title": "Experiments" }],
    "blocks": [{ "id": "experiment-run", "markdown": "muxfleet-experiment" }],
    "workTypes": [{ "id": "experiment.run", "schema": "schemas/work.json" }],
    "skills": [{ "id": "summarize-experiment", "path": "skills/summarize/SKILL.md" }]
  }
}
```

Manifest 中可以使用局部 ID，但 Host 注册时必须将其规范化为
`<extension-id>/<local-id>`，保证全局唯一。`apiVersion` 用于稳定 Host API，Work 和
插件数据则通过独立 Schema 版本迁移，避免应用升级后静默破坏用户 Workspace。

### 权限与运行隔离

建议按能力而不是按底层实现授权：

| 权限 | 能力 |
| --- | --- |
| `workspace:read` | 读取当前 Workspace 基础信息 |
| `notes:read:selected` | 读取用户明确选择的 Note |
| `notes:write:selected` | 修改用户明确选择的 Note |
| `works:create:<type>` | 创建指定类型的 Work |
| `works:control:own` | 控制由该扩展创建的 Work |
| `works:control:any` | 控制 Workspace 中其他 Work，属于高风险权限 |
| `terminal:attach` | 读取终端会话输出 |
| `terminal:input` | 向终端写入输入，属于高风险权限 |
| `agents:register-tool` | 向 Agent 注册结构化 Tool |
| `network:<origin>` | 访问声明的网络域名 |
| `secrets:<name>` | 通过不可导出的 handle 使用指定 Secret |

首版不向社区插件开放通用 Shell、任意文件系统和原始 Tauri IPC。需要终端执行时，插件
必须创建或控制 Work；需要凭据时，通过 Secret handle 使用，不能读取明文后自行保存。

推荐的运行层级：

| 层级 | 运行方式 | 适用范围 |
| --- | --- | --- |
| Declarative | Host 解析 Skill、Schema、模板和声明式布局 | 默认可安装 |
| Sandboxed | Worker 运行逻辑，iframe 或 Host-rendered UI 提供自定义界面 | 社区 Plugin |
| Trusted | 与宿主更紧密集成，但需要签名或开发者模式明确授权 | 核心 Plugin、本地开发与必要适配器 |

Worker 负责非 UI 逻辑但不能直接操作 DOM；iframe 负责社区自定义 UI 但没有 Tauri 能力；
所有 SSH、PTY、文件和网络操作都必须通过 Host Permission Broker。未经信任的插件代码
不能直接加载到拥有 `window.__TAURI_INTERNALS__` 的主 WebView。

安装时展示静态权限，第一次执行高风险动作时再次确认。所有 Work 创建、控制、Note
写入、网络请求和 Secret 使用都应进入审计记录。Skill 比 Plugin 风险低，但不是零风险，
因为它仍可能通过 Agent 和 Host Tool 改变用户数据或触发执行。

### 生命周期

```text
discover → validate → request permissions → activate → register → run → deactivate
```

- Discover：扫描内置、用户安装和 Workspace 启用的 Package。
- Validate：校验 Manifest、版本兼容性、签名、Schema 和贡献点冲突。
- Request permissions：首次启用或权限升级时请求用户授权。
- Activate：根据 `activationEvents` 延迟启动，避免所有插件跟随应用启动。
- Register：向 Registry 注册 Command、Block、Work Type、Panel、Skill 和 Tool。
- Run：通过 Host API 工作，错误、资源和性能按扩展隔离。
- Deactivate：撤销注册、取消事件、关闭 Worker 并释放 UI；不删除用户 Work 和 Note 数据。

### 开发与分发路线

#### Phase E0：扩展骨架

- 定义 `manifest.json`、Extension Package 目录和兼容性规则。
- 建立 Extension Registry、生命周期、Disposable 和统一错误边界。
- 首先支持本地 Skill Package、内置 Plugin 和开发者模式下的本地 Plugin。
- 提供 Command、Skill、Note Block、Work Template 和 Panel 注册点。
- 将 `activePanel` 从固定联合类型改为动态字符串 ID。
- 提供受限 Workspace API，禁止插件直接访问 Store 和原始 Tauri IPC。
- 缺少插件时安全展示未知 Block 与 Work，不破坏原始数据。

#### Phase E1：可执行扩展

- 支持自定义 Work Type、Work Provider 和统一状态/动作协议。
- 提供社区 Plugin 沙箱、权限 Broker、审计记录和性能限制。
- 支持扩展设置、隔离存储、Secret handle 和限定域名的网络访问。
- 支持按 Workspace 启用扩展，以及 Workspace 级配置和布局恢复。
- 提供开发工具、热重载、Manifest 校验和 Extension API 类型包。

#### Phase E2：生态

- 插件市场、签名、审核、更新、回滚和依赖解析。
- Workspace 可以声明所需扩展，并在分享时提示安装缺失 Package。
- 支持受控自动化 Trigger，例如 Work 完成后调用 Skill 或更新 Note。
- 支持团队策略，限制可安装来源、权限和网络访问范围。

### 完整扩展示例

一个“实验管理”Hybrid Package 可以同时提供：

- `experiment.run` Work Type，连接训练任务和外部实验平台。
- `experiment-run` Note Block，在实验记录中显示状态、指标和终端入口。
- `Experiments` Panel，集中展示所有实验并支持筛选和比较。
- `Create experiment` Command，从模板创建 Work 和实验 Note。
- `summarize-experiment` Skill，让 Agent 读取结果并生成实验总结。

这类 Package 体现了 MuxFleet 与传统笔记插件系统的差异：扩展不只是修改编辑器外观，
而是可以把新的知识表达、新的执行对象和新的工作界面一起带入 Workspace。

## 产品原则

1. **Workspace first**：先选择目标，再进入文档、对话或执行，而不是先选择工具。
2. **自由组合**：Workspace 不应被限制为单一类型，所有能力都按需出现。
3. **上下文可流动**：信息可以被引用和转化，不依赖用户反复复制粘贴。
4. **过程可恢复**：笔记、对话和任务都需要持久化，终端运行与界面生命周期解耦。
5. **用户保持控制**：Agent 的读取范围和执行动作必须可见、可确认、可追溯。
6. **本地优先**：默认在本地保存数据，远程同步是显式能力而不是使用前提。
7. **开放与可迁移**：优先使用 Markdown、JSONL、YAML 等透明格式，避免锁定用户数据。
8. **远程端轻量**：尽量复用 SSH、tmux 等成熟基础设施，不要求每台服务器运行常驻服务。

## 典型场景

### 研究与实验

用户创建一个研究 Workspace，在 Note 中记录论文、假设和实验计划，在对话中让 Agent
分析方案，再通过多个远程 Terminal Task 启动训练和监控。实验完成后，关键指标和结论
直接沉淀回 Workspace 文档。

### 软件开发

一个功能对应一个 Workspace。需求、设计和待办保存在 Note 中，Agent 对话围绕代码库
持续进行，开发服务器、测试、日志和部署分别作为 Terminal Task 运行。重新打开 Workspace
即可恢复整个开发现场。

### 运维与故障排查

一个故障对应一个临时 Workspace。用户汇总现象和时间线，连接多台服务器查看状态，
让 Agent 基于日志协助排查，并将执行过的操作和最终结论保留下来形成复盘文档。

### 纯笔记

Workspace 不要求存在服务器、终端或 Agent。用户可以把它当作轻量、独立、可同步的
笔记单元使用，并在需要执行或讨论时再添加其他能力。

## 需求范围

### P0：统一工作区

P0 的目标是证明“对话、终端与笔记可以围绕同一个目标持续协作”。

| 编号 | 需求 | 验收标准 |
| --- | --- | --- |
| WS-01 | 创建、打开、重命名和删除 Workspace | 用户可以管理多个彼此独立的 Workspace |
| WS-02 | Workspace 按需包含 Note、Conversation 和 Terminal Task | 三种内容可以单独存在，也可以同时存在，不使用互斥类型限制 |
| WS-03 | 切换并恢复 Workspace | 重新进入后恢复文档、对话、任务配置和可获取的运行状态 |
| N-01 | 编辑和预览 Markdown 文档 | 支持新建、保存、分层组织和删除文档 |
| C-01 | 保存连续对话 | 支持用户消息、助手消息、工具调用和历史加载 |
| C-02 | 接入至少一种可执行 Agent | Agent 能在 Workspace 中持续会话，而非一次性问答 |
| T-01 | 配置终端任务 | 每个任务至少包含主机、工作目录和命令 |
| T-02 | 管理终端任务 | 支持启动、停止、状态查看、重连和交互 |
| T-03 | 保持远程任务运行 | 关闭桌面应用后，由 tmux 承载的任务继续运行 |
| CTX-01 | 向对话提供 Workspace 上下文 | 用户可以明确选择文档或任务信息交给 Agent |
| CTX-02 | 将过程沉淀为 Note | 对话内容或终端输出能够保存或引用到文档 |
| SAFE-01 | 明确执行与数据边界 | Agent 操作可见，危险操作需确认，敏感数据默认不同步 |

### P1：上下文流动

- 文档、对话、任务和输出拥有稳定引用，可互相跳转。
- 支持将消息、代码块、命令和输出一键转为 Note 内容。
- Agent 可以基于用户选择的 Workspace 上下文工作，并展示引用来源。
- 支持 Workspace 内搜索，以及跨 Note、Conversation 和 Task 的结果聚合。
- 支持更灵活的内容布局，例如页面、列表、看板或分栏视图。
- 支持任务模板、任务依赖、批量启动和运行结果摘要。

### P2：协作与扩展

- 多设备同步完整 Workspace，并允许用户配置同步范围。
- Workspace 分享、协作、权限和变更历史。
- 支持更多 Agent、模型、终端后端和编辑器适配器。
- 支持自动化规则，例如任务完成后通知 Agent 或更新 Note。
- 提供可扩展协议，使第三方工具能够读写 Workspace 上下文。

## MVP 验收场景

1. 用户可以创建一个只有 Markdown 文档的 Workspace，不配置任何服务器或 Agent。
2. 用户可以创建一个只有多台服务器终端任务的 Workspace，并统一查看任务状态。
3. 用户可以在同一个 Workspace 中同时拥有文档、对话和终端任务。
4. 用户关闭并重新打开应用后，文档和对话仍然存在，远程 tmux 任务仍在运行。
5. 用户可以把指定文档或任务状态提供给 Agent，而不需要手工复制全部上下文。
6. 用户可以把有价值的对话内容或终端结果沉淀到 Workspace 文档中。

## 非目标

- 不重新实现一个终端复用器，远程任务持久化优先交给 tmux。
- 不在 MVP 阶段替代完整 IDE、Notion 或通用团队协作平台。
- 不要求远程服务器开放额外端口或部署重量级常驻服务。
- 不默认把 SSH 凭据、完整终端日志、对话或运行状态上传到云端。
- 不让 Agent 在用户不可见的情况下任意读取数据或执行高风险操作。

## 当前原型

当前仓库已完成一条从桌面界面到远程 tmux 的 MVP 垂直链路，但统一 Workspace 模型
仍在演进中。

| 能力 | 当前状态 |
| --- | --- |
| Workspace YAML 配置与切换 | 已实现 |
| Workspace Markdown 文档 | 已实现编辑、预览、本地存储和 Markdown-only 同步 |
| SSH 连接多台服务器 | 已实现，使用系统 OpenSSH |
| tmux 任务启动、停止与状态刷新 | 已实现 |
| xterm.js 终端连接与交互 | 已实现 |
| 本地 JSONL 对话 | 已实现基础存储与展示 |
| OpenCode 会话接入 | 已实现原型接入 |
| Note、Conversation、Terminal Task 在同一 Workspace 自由组合 | 部分实现，当前界面仍受 `type` 分流限制 |
| Work 嵌入 Milkdown Note Block | 待实现，当前仅完成目标模型设计 |
| Extension Package、Skill 与 Plugin Host | 待实现，当前仅完成需求与架构设计 |
| 文档、对话与终端之间的上下文引用和转化 | 待实现 |
| 完整 Workspace 同步 | 待实现，当前仅同步 Markdown |

当前配置格式仍是原型接口，后续会随着统一 Workspace 模型调整：

```yaml
version: 1
name: robot-lab
tasks:
  - id: training
    name: Training
    host: a6000
    cwd: ~/R2S2R
    command: uv run python train.py
    autostart: false
```

## 当前技术结构

MuxFleet 目前由桌面客户端和轻量远程 Agent 组成：

- **Tauri / Rust**：桌面窗口、PTY、SSH 子进程、Workspace 文件读写。
- **React / TypeScript**：Workspace UI、状态管理、文档、对话和终端交互。
- **Python `muxfleet-agent`**：通过 SSH stdio 管理远程 tmux 会话。
- **tmux**：承载远程任务生命周期，保证关闭桌面应用后任务仍然运行。

远程服务器只需要 `tmux` 和 `uv`，不需要常驻 daemon、systemd 服务或额外开放端口：

```bash
uvx --from git+https://github.com/<you>/muxfleet@v0.1.0 \
  muxfleet-agent serve --stdio
```

当前本地数据目录：

```text
~/.muxfleet/
├── workspaces/   Workspace YAML
├── docs/         Workspace Markdown
├── chat/         本地 JSONL 对话
└── settings.json 本地设置
```

## 仓库结构

```text
muxfleet/
├── pyproject.toml          # muxfleet-agent Python package
├── src/muxfleet_agent/     # remote agent: cli, protocol, tmux, models
├── desktop/                # Tauri desktop client
├── docs/                   # VitePress workspace documentation site
├── deploy/                 # optional deployment helpers
├── examples/               # workspace YAML examples
├── tools/                  # docs sync and repository tools
└── .github/workflows/      # CI and Pages workflows
```

## 本地开发

远程 Agent：

```bash
uv sync
uv run muxfleet-agent hello
uv run muxfleet-agent doctor
uv run muxfleet-agent snapshot
```

桌面应用与文档站：

```bash
bun run desktop
bun run docs
bun run docs:build
```

## Status

MuxFleet 目前处于 MVP 原型阶段。近期重点不是增加更多彼此独立的功能，而是完成统一
Workspace 模型，让笔记、对话和终端真正共享上下文并形成完整工作闭环。

## License

GNU Affero General Public License v3.0 (AGPL-3.0). 集成自第三方项目的组件及其
许可证、固定 commit 清单见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
