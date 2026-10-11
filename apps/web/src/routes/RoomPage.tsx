import { useParams } from "react-router";

import { EmptyState } from "../components/ui/EmptyState";

export function RoomPage() {
  const { roomId } = useParams<{ roomId: string }>();

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Listening room</p>
        <h1 className="text-2xl font-semibold text-zinc-50">{roomId ?? "Unknown room"}</h1>
      </header>

      <EmptyState
        title="Room details are not available yet"
        description="Presence, shared playback, and the queue will be built in later milestones."
      />
    </div>
  );
}
