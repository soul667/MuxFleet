// AI chat helper for the local chat provider: sends the conversation to the
// configured OpenAI-compatible endpoint (Settings → AI, or the opencode
// 中转站 key loaded into the environment) and returns the reply.

import type { ChatMessage } from "../../stores/serverStore";

interface AiSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export async function aiChat(
  settings: AiSettings,
  history: ChatMessage[],
  prompt: string,
): Promise<string> {
  const { baseUrl, apiKey, model } = settings;
  if (!baseUrl || !model) {
    throw new Error("AI 未配置：请在 设置 → AI 中填写 Base URL 和模型");
  }
  const endpoint = `${baseUrl.replace(/\/$/, "")}/chat/completions`;

  const messages = [
    {
      role: "system",
      content:
        "你是 MuxFleet 中的助手。回答用户的问题；涉及文档或任务时简洁说明，需要时可以建议使用 /doc、/task 命令。",
    },
    ...history
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-8)
      .map((m) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: m.content,
      })),
    { role: "user", content: prompt },
  ];

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ model, messages }),
  });
  if (!response.ok) {
    throw new Error(`AI request failed: HTTP ${response.status}`);
  }
  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const reply = data.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error("AI 返回了空回复");
  return reply;
}
