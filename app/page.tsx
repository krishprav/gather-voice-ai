import { liveRoomConfig } from "@/lib/room-access";
import GatherRoom from "./gather-room";

export const dynamic = "force-dynamic";

export default async function Home() {
  return <GatherRoom configured={Boolean(await liveRoomConfig())} />;
}
