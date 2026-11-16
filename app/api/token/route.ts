import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";
import { validateJoin } from "@/lib/room-contract.mjs";
import { runtimeEnv } from "@/lib/runtime";

export async function POST(request: Request) {
  if (request.headers.get("origin") &&
      request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "Join from the Gather app." }, { status: 403 });
  }
  if (Number(request.headers.get("content-length") || 0) > 4096) {
    return Response.json({ error: "Request too large." }, { status: 413 });
  }
  let input;
  try { input = await request.json(); } catch {
    return Response.json({ error: "Invalid join request." }, { status: 400 });
  }
  const values = validateJoin(input);
  if (values.error) return Response.json(values, { status: 400 });
  const env = await runtimeEnv();
  if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) {
    return Response.json({ error: "Live rooms need a LiveKit connection. You can explore the demo now.",
      code: "setup_required" }, { status: 503 });
  }
  const token = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: `human-${crypto.randomUUID()}`, name: values.name, ttl: "15m",
  });
  token.addGrant({ roomJoin: true, room: values.room, canPublish: true,
    canSubscribe: true, canPublishData: true });
  token.roomConfig = new RoomConfiguration({ maxParticipants: 7,
    agents: [new RoomAgentDispatch({ agentName: "gather-agent" })] });
  return Response.json({ token: await token.toJwt(), url: env.LIVEKIT_URL, room: values.room },
    { headers: { "Cache-Control": "no-store" } });
}
