export function validateJoin(input: unknown): { error: string; name?: never; room?: never } |
  { name: string; room: string; error?: never };

type AgentEvent =
  | { type: "transcript"; name: string; text: string; identity: string; role: "user" | "assistant" }
  | { type: "agent_state"; state: "waiting" | "thinking" | "speaking" | "listening" | "muted"; muted?: unknown }
  | { type: "settings"; quiet_ms: number }
  | { type: "response_latency"; ms: number }
  | { type: "interrupted" }
  | { type: "error"; message: string };

export function acceptAgentEvent(data: unknown): AgentEvent | null;
