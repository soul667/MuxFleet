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
├── Terminal Tasks  本地或远程的可恢复执行任务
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

### Terminal Task

Terminal Task 是可以被管理、恢复和引用的执行单元。

- 描述运行主机、工作目录、启动命令和启动策略。
- 支持本地或远程主机，以及多个任务并行运行。
- 支持启动、停止、重连、交互和状态查看。
- 任务生命周期独立于桌面窗口，关闭 MuxFleet 不应终止远程长任务。

### Context Link

Context Link 表达不同内容之间的关系，是“融为一体”而非“并排展示”的关键。

- 哪段对话产生了这条结论。
- 哪个任务执行了这条命令。
- 哪份文档是 Agent 的输入来源。
- 哪段输出被保存到了哪篇 Note。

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

MIT License.
