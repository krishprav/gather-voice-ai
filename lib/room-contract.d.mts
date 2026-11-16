export function validateJoin(input: unknown): { error: string; name?: never; room?: never } |
  { name: string; room: string; error?: never };
export function acceptAgentEvent(data: unknown): Record<string, any> | null;
