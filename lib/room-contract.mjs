export function validateJoin(input) {
  if (!input || typeof input !== "object") return { error: "Enter a name and room code." };
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const room = typeof input.room === "string" ? input.room.trim().toLowerCase() : "";
  if (!name || name.length > 40 || /[\x00-\x1f]/.test(name)) {
    return { error: "Use a display name between 1 and 40 characters." };
  }
  if (!/^gather-[a-z0-9]{8,24}$/.test(room)) {
    return { error: "Use a valid Gather room link." };
  }
  return { name, room };
}

export function acceptAgentEvent(data) {
  if (!data || typeof data !== "object") return null;
  if (data.type === "transcript" && typeof data.text === "string" &&
      typeof data.name === "string" && typeof data.identity === "string" &&
      ["user", "assistant"].includes(data.role)) {
    return { ...data, text: data.text.slice(0, 4000), name: data.name.slice(0, 60) };
  }
  if (data.type === "agent_state" &&
      ["waiting", "thinking", "speaking", "listening", "muted"].includes(data.state)) return data;
  if (data.type === "settings" && Number.isFinite(data.quiet_ms) &&
      data.quiet_ms >= 600 && data.quiet_ms <= 1800) return data;
  if (data.type === "response_latency" && Number.isFinite(data.ms) && data.ms >= 0) return data;
  if (data.type === "interrupted") return data;
  if (data.type === "error" && typeof data.message === "string") return data;
  return null;
}
