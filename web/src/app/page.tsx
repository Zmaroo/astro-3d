import Scene from "./Scene";
import TimeControls from "@/components/TimeControls";
import NowPanel from "@/components/NowPanel";
import { findHalleyVisit } from "@/lib/halleyVisits";

export default async function Home({ searchParams }: { searchParams: Promise<{ halley?: string | string[] }> }) {
  const visit = findHalleyVisit((await searchParams).halley);

  return (
    <main className="relative w-full h-screen bg-black overflow-hidden">
      <Scene key={visit?.id ?? "home"} initialHalleyVisit={visit?.id} />
      <NowPanel />
      <TimeControls />
    </main>
  );
}
