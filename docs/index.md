---
layout: home

hero:
  name: MuxFleet
  text: 让对话、终端与笔记融为一体
  tagline: 一个以 Workspace 为核心的桌面工作环境。笔记、AI 对话和远程终端任务围绕同一个目标持续协作——重新打开即可恢复整个工作现场。
  actions:
    - theme: brand
      text: 快速开始
      link: /workspaces/
    - theme: alt
      text: GitHub
      link: https://github.com/soul667/MuxFleet

features:
  - title: Workspace 即目标
    details: 一个 Workspace 可以是笔记单元，也可以是一组运行在本地或远程服务器上的终端任务，还可以同时包含笔记、对话和 Agent 执行过程。
  - title: 笔记是工作画布
    details: 在笔记中嵌入任务、终端、代码块和折叠块；打开 / 输入拼音即可快速插入——像 wolai 一样快。
  - title: 对话驱动执行
    details: 接入 opencode / codex，消息流实时渲染：工具调用、代码高亮、公式、折叠，开箱即用。
  - title: 远程任务不中断
    details: 远程任务由 tmux 承载，关闭应用不会停止训练、部署和监控。
  - title: 扩展机制
    details: 一个 Extension Package 可以是 Skill，也可以是 Plugin——自定义面板、Work 类型、笔记块和命令。
  - title: 本地优先
    details: Markdown、JSONL、YAML 透明格式，Markdown-only 云同步，敏感数据默认留在本地。
---

## 安装与开发

远程 Agent（服务器只需 `tmux` 和 `uv`）：

```bash
uvx --from git+https://github.com/soul667/MuxFleet@v0.1.0 \
  muxfleet-agent serve --stdio
```

桌面应用：

```bash
bun install --cwd desktop
bun run desktop
```

## 数据目录

```text
~/.muxfleet/
├── workspaces/   Workspace YAML
├── docs/         Workspace Markdown
├── chat/         本地 JSONL 对话
└── settings.json 本地设置
```
