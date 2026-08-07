# MuxFleet 使用教程

> 让对话、终端与笔记融为一体。本文带你从零开始用好 MuxFleet 的每个核心能力。

## 一、Workspace 是什么

Workspace 是 MuxFleet 的核心概念：**一个围绕目标的持续上下文容器**。

- 它可以只是一个笔记单元（类似 Notion 页面）。
- 它也可以是一组运行在本地或远程服务器上的终端任务。
- 它还可以同时包含笔记、AI 对话和 Agent 执行过程。

> 重要：MuxFleet **不区分工作区类型**。每个工作区默认都配备所有面板
> （Tasks / Docs / Board / Favorites / Chat），你可以在设置里选择显示哪些。

### 创建一个 Workspace

1. 顶部工具栏点击 **+（New workspace）**。
2. 输入名称，例如 `robot-lab`。
3. 完成后会在 `~/.muxfleet/workspaces/robot-lab.yaml` 生成配置。

### Workspace YAML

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

- `host` 是 SSH 别名或 `local`。
- `autostart: true` 的任务会在点击 **Apply** 后自动启动。
- 也兼容 tmuxp 格式（`session_name` / `windows` / `panes`）。

## 二、笔记（Docs）

笔记是 MuxFleet 的工作画布：可以写文档、嵌入代码块、折叠块、公式和任务引用。

### 快速输入（/ 与拼音）

在编辑器里输入 `/` 弹出插入面板，支持：

- **拼音快捷**：输入 `zd` 回车 → 折叠块；`fgx` → 分割线；`yswz` → 引述；
  `szlb` → 数字列表；`rq` → 日期；`dblb` → 待办列表……
- 所有快捷方式可在 **设置 → Shortcuts** 中自定义。

### 代码块

输入 ```` ```python ```` 即可。代码块特性：

- **wolai 风格顶栏**：语言标签 + 折叠按钮。
- **双击代码区域自动复制**，右上角也有复制按钮。
- 聊天里渲染的代码块带 **highlight.js 语法高亮**。

### 折叠块

输入 `zd`（或 ```` ```muxfleet-fold ````）插入折叠块：

````markdown
```muxfleet-fold
折叠块标题
折叠块内部的 markdown 内容……
```
````

点击箭头展开/收起——适合收纳实验结论、注意事项。

### LaTeX 公式

- 行内公式：输入 `$E = mc^2$` 自动转为行内公式。
- 行间公式：输入 `$$` 加空格，自动创建 LaTeX 块。

### 其他笔记能力

- `[[wiki 链接]]`：页面双链，自动补全（`[[` 触发）。
- `#标签`：自动生成标签云。
- 编辑时按 `⌘P` 快速切换文档。
- 文档可归档（Archive）、重命名、删除，支持文件夹层级。

## 三、聊天（Chat）

聊天面板可以接入 **opencode / codex / local** 三种后端。

### 切换后端

顶部选择器切换 Provider。opencode 需要本地运行 opencode server，
codex 需要安装 codex CLI（`codex --version` 可检测）。

### 输入技巧

- `@` 引用文档：输入 `@` 弹出文档选择，引用内容会作为上下文发送。
- `/doc <path>` 创建文档。
- `/task <name> [host] [cmd]` 添加终端任务。
- `/docs` 列出工作区文档。

### 消息渲染

- 用户消息右侧气泡，助手消息左侧流式渲染。
- 工具调用（bash / edit / grep 等）以折叠行展示，可展开看输入输出。
- 代码块语法高亮；LaTeX 公式直接渲染；`muxfleet-fold` 折叠块可展开。

## 四、任务与看板（Tasks / Board）

- **Tasks**：卡片列表，可运行、停止、预览终端、编辑、删除任务。
- **Board**：看板视图，按状态（Running / Idle / Exited / Missing）分组。
- 布局可在 **设置 → AI 上方** 的 Tasks layout 选择（单列/两列/三列/看板）。
- 远程任务由 tmux 承载，**关闭应用不会停止训练**。

## 五、收藏夹（Favorites）

保存常用链接、仓库和代码片段，支持一键打开/复制。

## 六、扩展（Extensions）

侧边栏 Extensions 视图显示已安装的扩展包和 Skills。

- **Workspace Stats**：工作区统计面板。
- **Code Snippets**：常用代码片段，点击复制。
- 扩展系统支持 Panel / Command / Skill / Block / Work Type 等贡献点，
  一个 Package 可以是 Skill、Plugin 或两者混合。

## 七、设置

设置面板包含：

- **Cloud sync**：Markdown-only 云同步（Push / Pull）。
- **Workspace board**：当前工作区 YAML 编辑。
- **AI**：内联 AI 补全开关、Base URL、模型。API key 优先从
  opencode 配置（中转站）或环境变量 `MUXFLEET_AI_API_KEY` 读取，
  **永不落盘**。
- **Panels**：选择工具栏显示哪些面板（默认全部）。
- **Shortcuts**：自定义 `/` 拼音快捷方式。

## 八、数据目录

```text
~/.muxfleet/
├── workspaces/   Workspace YAML
├── docs/         Workspace Markdown
├── chat/         本地 JSONL 对话
└── settings.json 本地设置
```
