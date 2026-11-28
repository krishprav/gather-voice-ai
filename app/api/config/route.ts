import { liveRoomConfig } from "@/lib/room-access";

export async function GET() {
  return Response.json({ configured: Boolean(await liveRoomConfig()) },
    { headers: { "Cache-Control": "no-store" } });
}
