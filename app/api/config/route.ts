import { runtimeEnv } from "@/lib/runtime";

export async function GET() {
  const env = await runtimeEnv();
  return Response.json({ configured: Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY &&
    env.LIVEKIT_API_SECRET) }, { headers: { "Cache-Control": "no-store" } });
}
