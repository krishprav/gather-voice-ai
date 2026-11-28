import { timingSafeEqual } from "node:crypto";
import { runtimeEnv } from "./runtime";

const encoder = new TextEncoder();
const inviteLifetime = 2 * 60 * 60;

export async function liveRoomConfig() {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret,
    GATHER_HOST_KEY: hostKey } = await runtimeEnv();
  if (!url || !key || !secret || !hostKey || hostKey.length < 24) return null;

  const endpoint = URL.parse(url);
  if (endpoint?.protocol !== "wss:" &&
      !(endpoint?.protocol === "ws:" && ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname))) {
    return null;
  }
  return { url, key, secret, hostKey };
}

export function isHostKey(candidate: string, hostKey: string) {
  const received = encoder.encode(candidate);
  const expected = encoder.encode(hostKey);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

async function inviteKey(hostKey: string) {
  return crypto.subtle.importKey("raw", encoder.encode(hostKey),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

const invitePayload = (room: string, expires: number) => encoder.encode(`gather-invite-v1:${room}:${expires}`);

export async function createInvite(room: string, hostKey: string) {
  const expires = Math.floor(Date.now() / 1000) + inviteLifetime;
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", await inviteKey(hostKey), invitePayload(room, expires)));
  const signature = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${expires}.${signature}`;
}

export async function verifyInvite(room: string, invite: string, hostKey: string) {
  const match = /^(\d{10})\.([a-f0-9]{64})$/.exec(invite);
  if (!match) return false;
  const expires = Number(match[1]);
  if (expires <= Math.floor(Date.now() / 1000)) return false;
  const signature = Uint8Array.from(match[2].match(/../g)!, hex => parseInt(hex, 16));
  return crypto.subtle.verify("HMAC", await inviteKey(hostKey), signature, invitePayload(room, expires));
}
