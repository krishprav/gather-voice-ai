import { AccessToken, RoomAgentDispatch, RoomConfiguration, TrackSource } from "livekit-server-sdk";
import { validateJoin } from "@/lib/room-contract.mjs";
import { createInvite, isHostKey, liveRoomConfig, verifyInvite } from "@/lib/room-access";

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return reply({ error: "Join from the Gather app." }, 403);
  }
  const config = await liveRoomConfig();
  if (!config) return reply({ error: "Live rooms are unavailable here. You can still try the demo." }, 503);

  let input;
  try {
    const reader = request.body?.pipeThrough(new TextDecoderStream()).getReader();
    let body = "";
    if (reader) {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        body += value;
        if (body.length > 4096) {
          await reader.cancel();
          return reply({ error: "Request too large." }, 413);
        }
      }
    }
    input = JSON.parse(body);
  } catch {
    return reply({ error: "Invalid join request." }, 400);
  }
  const values = validateJoin(input);
  if (!values.room) return reply(values, 400);

  const isHost = typeof input.hostKey === "string" && isHostKey(input.hostKey, config.hostKey);
  if (!isHost && (typeof input.invite !== "string" ||
      !(await verifyInvite(values.room, input.invite, config.hostKey)))) {
    return reply({ error: "Use a current room invitation or the host key." }, 403);
  }

  const role = isHost ? "host" : "guest";
  const token = new AccessToken(config.key, config.secret, {
    identity: `gather-${role}-${crypto.randomUUID()}`, name: values.name, ttl: "15m",
  });
  token.addGrant({ roomJoin: true, room: values.room, canPublish: true,
    canPublishSources: [TrackSource.MICROPHONE], canSubscribe: true,
    canPublishData: true, canUpdateOwnMetadata: false });
  token.roomConfig = new RoomConfiguration({ maxParticipants: 7, emptyTimeout: 60,
    agents: isHost ? [new RoomAgentDispatch({ agentName: "gather-agent" })] : [] });
  const invite = isHost ? await createInvite(values.room, config.hostKey) : undefined;
  return reply({ token: await token.toJwt(), url: config.url, role, invite });
}
