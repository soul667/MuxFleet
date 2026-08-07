<script setup>
import { ref, onMounted } from "vue";
import { useData } from "vitepress";

const { lang } = useData();
const isEn = lang.value === "en-US";

const installCode = `# 远程 Agent（每台服务器）
uvx --from git+https://github.com/soul667/MuxFleet@v0.1.0 \\
  muxfleet-agent serve --stdio

# 桌面应用
bun install --cwd desktop
bun run desktop`;

// terminal typing effect
const terminalLines = ref([
  { html: '<span class="text-indigo-300">$</span> muxfleet-agent doctor', delay: 400 },
  { html: '<span class="text-emerald-400">✓</span> tmux ready · ssh a6000 connected', delay: 700 },
  { html: '<span class="text-slate-500">┌ Training · a6000 · ~/R2S2R</span> <span class="text-emerald-400">running</span>', delay: 900 },
  { html: '<span class="text-slate-500">│ Epoch 12/100 · loss 0.341</span>', delay: 1100 },
  { html: '<span class="text-slate-500">└──</span> <span class="text-amber-300">uv run python train.py</span>', delay: 1300 },
  { html: '<span class="text-slate-400 italic">▸ thinking: 训练曲线已收敛，开始分析…</span>', delay: 1500 },
  { html: '<span class="text-sky-300">[✔]</span> read 实验记录.md', delay: 1700 },
  { html: '<span class="text-sky-300">[✔]</span> write 实验记录.md <span class="text-slate-500">· 追加实验结论</span>', delay: 1900 },
  { html: '<span class="text-emerald-400">✓</span> 已写入 实验记录.md —— 训练与实验工作区', delay: 2100 },
]);
const visibleLines = ref(0);

onMounted(() => {
  terminalLines.value.forEach((_, i) => {
    window.setTimeout(() => {
      visibleLines.value = i + 1;
    }, terminalLines.value[i].delay);
  });
});

const features = [
  { icon: "🎯", title: "Workspace 即目标", desc: "一个 Workspace 可以是笔记单元，也可以是一组远程终端任务，还可以同时包含笔记、对话和 Agent 执行过程。" },
  { icon: "📝", title: "笔记是工作画布", desc: "在笔记中嵌入任务、终端、代码块和折叠块；打开 / 输入拼音即可快速插入——像 wolai 一样快。" },
  { icon: "⚡", title: "对话驱动执行", desc: "接入 opencode / codex，消息流实时渲染：工具调用、代码高亮、LaTeX 公式、折叠块，开箱即用。" },
  { icon: "🛰️", title: "远程任务不中断", desc: "远程任务由 tmux 承载，关闭应用不会停止训练、部署和监控——重新打开即可继续。" },
  { icon: "🧩", title: "扩展机制", desc: "一个 Extension Package 可以是 Skill，也可以是 Plugin——自定义面板、Work 类型、笔记块和命令。" },
  { icon: "🔒", title: "本地优先", desc: "Markdown、JSONL、YAML 透明格式；Markdown-only 云同步，敏感数据默认留在本地。" },
];
</script>

<template>
  <div class="relative min-h-screen overflow-hidden bg-[#07080c] text-slate-100 antialiased">
    <!-- animated background -->
    <div class="pointer-events-none fixed inset-0">
      <div
        class="absolute inset-0 bg-[linear-gradient(rgba(120,150,220,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(120,150,220,0.05)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_90%_70%_at_50%_0%,#000_30%,transparent_75%)]"
      ></div>
      <div class="absolute -top-40 -left-32 h-[520px] w-[520px] rounded-full bg-indigo-500/50 blur-[90px] animate-pulse" />
      <div class="absolute top-[8%] -right-40 h-[460px] w-[460px] rounded-full bg-purple-500/40 blur-[90px] animate-pulse [animation-delay:-4s]" />
      <div class="absolute bottom-[-140px] left-1/3 h-[380px] w-[380px] rounded-full bg-sky-500/35 blur-[90px] animate-pulse [animation-delay:-8s]" />
    </div>

    <div class="relative mx-auto max-w-6xl px-6 pt-24 pb-16 sm:pt-28">
      <!-- hero -->
      <section class="text-center">
        <div class="mb-8 flex items-center justify-center gap-3">
          <div class="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-sm text-slate-400 backdrop-blur">
            <span class="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)] animate-pulse" />
            MuxFleet v0.1 · open source
          </div>
          <a :href="isEn ? '/MuxFleet/en/' : '/MuxFleet/'" class="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-slate-400 backdrop-blur transition-colors hover:bg-white/10">
            {{ isEn ? "中文" : "English" }}
          </a>
        </div>

        <h1 class="mx-auto mb-6 max-w-4xl text-5xl sm:text-7xl font-extrabold leading-tight tracking-tight bg-gradient-to-r from-slate-100 via-indigo-300 to-purple-300 bg-clip-text text-transparent">
          {{ isEn ? "Conversations, terminals<br />and notes, as one" : "让对话、终端与笔记<br />融为一体" }}
        </h1>

        <p class="mx-auto mb-10 max-w-2xl text-base sm:text-lg leading-relaxed text-slate-400">
          {{ isEn
            ? "A Workspace-first desktop environment where notes, AI conversations and remote terminal tasks collaborate around one goal — reopen and the whole work session is back."
            : "一个以 Workspace 为核心的桌面工作环境。笔记、AI 对话和远程终端任务围绕同一个目标持续协作——重新打开即可恢复整个工作现场。" }}
        </p>

        <div class="mb-16 flex flex-wrap items-center justify-center gap-4">
          <a
            :href="isEn ? '/MuxFleet/en/guide/' : '/MuxFleet/guide/'"
            class="group inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-500 px-7 py-3 text-base font-semibold text-white shadow-[0_8px_30px_rgba(99,102,241,0.35)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_40px_rgba(99,102,241,0.5)]"
          >
            {{ isEn ? "Get Started" : "使用教程" }}
            <span class="transition-transform group-hover:translate-x-0.5">→</span>
          </a>
          <a
            href="https://github.com/soul667/MuxFleet"
            target="_blank"
            rel="noreferrer"
            class="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-7 py-3 text-base font-semibold text-slate-200 backdrop-blur transition-all hover:-translate-y-0.5 hover:border-white/30 hover:bg-white/10"
          >
            ⭐ GitHub
          </a>
        </div>

        <!-- terminal mockup -->
        <div class="mx-auto mb-24 max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-[#0d0f16]/80 text-left shadow-[0_40px_100px_rgba(0,0,0,0.6)] backdrop-blur-xl animate-[rise_0.9s_cubic-bezier(0.22,1,0.36,1)_both]">
          <div class="flex items-center gap-2 border-b border-white/10 bg-white/5 px-4 py-3">
            <span class="h-3 w-3 rounded-full bg-[#ff5f57]" />
            <span class="h-3 w-3 rounded-full bg-[#febc2e]" />
            <span class="h-3 w-3 rounded-full bg-[#28c840]" />
            <span class="ml-2 font-mono text-xs text-slate-500">muxfleet — r2s2r</span>
          </div>
          <div class="min-h-[280px] p-5 font-mono text-[13px] leading-8">
            <div v-for="(line, i) in terminalLines" :key="i" class="opacity-0 transition-opacity duration-500" :class="{ 'opacity-100': visibleLines > i }" v-html="line.html" />
            <span v-if="visibleLines >= terminalLines.length" class="inline-block h-4 w-2 animate-pulse bg-indigo-300 align-text-bottom" />
          </div>
        </div>
      </section>

      <!-- features -->
      <section class="mb-24 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="(f, i) in features"
          :key="f.title"
          class="group rounded-2xl border border-white/10 bg-white/[0.035] p-7 backdrop-blur-md transition-all duration-300 hover:-translate-y-1.5 hover:border-purple-400/40 hover:shadow-[0_20px_50px_rgba(0,0,0,0.4)] animate-[rise_0.7s_cubic-bezier(0.22,1,0.36,1)_both]"
          :style="{ animationDelay: `${0.1 + i * 0.08}s` }"
        >
          <div class="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-purple-400/30 bg-gradient-to-br from-indigo-500/25 to-purple-500/20 text-xl transition-transform duration-300 group-hover:scale-110">
            {{ f.icon }}
          </div>
          <h3 class="mb-2 text-lg font-bold text-slate-100">{{ f.title }}</h3>
          <p class="text-sm leading-relaxed text-slate-400">{{ f.desc }}</p>
        </div>
      </section>

      <!-- install -->
      <section class="mb-16">
        <h2 class="mb-2 text-center text-3xl font-extrabold bg-gradient-to-r from-slate-100 to-indigo-300 bg-clip-text text-transparent">
          安装与开发
        </h2>
        <p class="mb-10 text-center text-slate-400">服务器只需 tmux 和 uv，桌面端一条命令启动</p>
        <div class="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-[#0d0f16]/80">
          <div class="flex items-center gap-2 border-b border-white/10 bg-white/5 px-4 py-3">
            <span class="h-3 w-3 rounded-full bg-[#ff5f57]" />
            <span class="h-3 w-3 rounded-full bg-[#febc2e]" />
            <span class="h-3 w-3 rounded-full bg-[#28c840]" />
            <span class="ml-2 font-mono text-xs text-slate-500">bash</span>
          </div>
          <pre class="overflow-x-auto p-5"><code class="font-mono text-[13.5px] leading-7 text-slate-300">{{ installCode }}</code></pre>
        </div>
      </section>

      <footer class="border-t border-white/5 pt-6 text-center text-sm text-slate-600">
        MuxFleet · MIT License · 让思考、记录和执行发生在同一个工作区
      </footer>
    </div>
  </div>
</template>

<style>
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(40px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
</style>
