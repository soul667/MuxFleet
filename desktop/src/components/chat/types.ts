// Types shared across the chat components.

export type Provider = "opencode" | "codex" | "local";

export interface ModelOption {
  value: string;
  label: string;
  providerID?: string;
}

export interface OpenCodeSession {
  id: string;
  title?: string;
  slug?: string;
  agent?: string;
  model?: { id?: string; providerID?: string };
}

export interface OpenCodePart {
  type: string;
  text?: string;
  tool?: string | { name?: string; title?: string };
  state?: { status?: string; input?: unknown; output?: unknown; title?: string; error?: string };
  [key: string]: unknown;
}

export interface OpenCodeMessage {
  info: { role: string; id: string; time?: { created?: number } };
  parts: OpenCodePart[];
}

export interface StreamTool {
  id: string;
  name: string;
  input: string;
  output?: string;
}

export interface StreamState {
  text: string;
  reasoning: string;
  tools: StreamTool[];
}

export interface ChatPaneProps {
  name: string;
}

export interface ChatHeaderData {
  name: string;
  provider: Provider;
  detected: Record<Provider, boolean>;
  onProviderChange: (provider: Provider) => void;
  sessions: OpenCodeSession[];
  sessionId: string | null;
  onSessionChange: (id: string | null) => void;
  onRefreshSessions: () => void;
  models: ModelOption[];
  modelId: string;
  onModelChange: (id: string) => void;
}
