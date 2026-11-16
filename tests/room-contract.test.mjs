import test from "node:test";
import assert from "node:assert/strict";
import { AccessToken, RoomAgentDispatch, RoomConfiguration, TokenVerifier } from "livekit-server-sdk";
import { acceptAgentEvent, validateJoin } from "../lib/room-contract.mjs";

test("join names and room codes are normalized, bounded and validated", () => {
  assert.deepEqual(validateJoin({ name: " Maya ", room: " GATHER-ABCDEF123456 " }),
    { name: "Maya", room: "gather-abcdef123456" });
  for (const value of [null, {}, { name: "x".repeat(41), room: "gather-abcdefgh" },
    { name: "a\nadmin", room: "gather-abcdefgh" },
    { name: "Maya", room: "../other-room" }, { name: "Maya", room: "gather-short" }]) {
    assert.ok(validateJoin(value).error);
  }
});

test("room events reject malformed messages and bound rendered content", () => {
  assert.equal(acceptAgentEvent({ type: "agent_state", state: "invented" }), null);
  assert.equal(acceptAgentEvent({ type: "settings", quiet_ms: 100 }), null);
  assert.equal(acceptAgentEvent({ type: "response_latency", ms: -1 }), null);
  assert.equal(acceptAgentEvent({ type: "transcript", role: "system", text: "x" }), null);
  const event = acceptAgentEvent({ type: "transcript", identity: "a", name: "Maya",
    text: "x".repeat(8000), role: "user" });
  assert.equal(event.text.length, 4000);
});

test("short-lived LiveKit token contains a room-scoped grant and agent dispatch", async () => {
  const key = "local-test-key", secret = "test-secret-for-offline-token-verification";
  const token = new AccessToken(key, secret, { identity: "human-test", name: "Maya", ttl: "15m" });
  token.addGrant({ roomJoin: true, room: "gather-abcdefgh1234", canPublish: true,
    canSubscribe: true, canPublishData: true });
  token.roomConfig = new RoomConfiguration({ maxParticipants: 7,
    agents: [new RoomAgentDispatch({ agentName: "gather-agent" })] });
  const claims = await new TokenVerifier(key, secret).verify(await token.toJwt());
  assert.equal(claims.video.room, "gather-abcdefgh1234");
  assert.equal(claims.video.roomJoin, true);
  assert.equal(claims.video.roomAdmin, undefined);
  assert.equal(claims.roomConfig.agents[0].agentName, "gather-agent");
  assert.equal(claims.roomConfig.maxParticipants, 7);
  assert.equal(claims.exp - claims.nbf, 900);
});
