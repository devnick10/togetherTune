import { useQuery } from "@tanstack/react-query";

import { TrackSourceLink } from "../components/music/TrackSourceLink";
import { RoomCard } from "../components/rooms/RoomCard";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState } from "../components/ui/ErrorState";
import { LoadingState } from "../components/ui/LoadingState";
import { useMusicTracks } from "../features/music/useMusicTracks";
import { CreateRoomForm } from "../features/rooms/CreateRoomForm";
import { JoinRoomForm } from "../features/rooms/JoinRoomForm";
import { listMyRooms } from "../features/rooms/api";
import { roomKeys } from "../features/rooms/keys";
import { formatRelativeTime } from "../features/social/state";
import { useRecentListening } from "../features/social/useRecentListening";
import { useAuth } from "../features/auth/useAuth";

function getDisplayName(user: { email?: string; user_metadata?: Record<string, unknown> } | null) {
  const metadataName = user?.user_metadata?.display_name;
  if (typeof metadataName === "string" && metadataName.trim().length > 0) {
    return metadataName;
  }
  return user?.email ?? "there";
}

export function HomePage() {
  const { user } = useAuth();
  const displayName = getDisplayName(user);

  const roomsQuery = useQuery({
    queryKey: roomKeys.list(),
    queryFn: listMyRooms,
  });

  const recentListening = useRecentListening();
  const recentTracks = useMusicTracks(recentListening.entries.map((entry) => entry.trackId));

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-zinc-50">Welcome, {displayName}</h1>
        <p className="text-sm text-zinc-400">
          Create a room or join one to start listening together.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="create-room-heading"
          className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-5"
        >
          <h2 id="create-room-heading" className="mb-3 text-base font-semibold text-zinc-100">
            Create a room
          </h2>
          <CreateRoomForm />
        </section>

        <section
          aria-labelledby="join-room-heading"
          className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-5"
        >
          <h2 id="join-room-heading" className="mb-3 text-base font-semibold text-zinc-100">
            Join a room
          </h2>
          <JoinRoomForm />
        </section>
      </div>

      <section aria-labelledby="my-rooms-heading" className="flex flex-col gap-3">
        <h2 id="my-rooms-heading" className="text-base font-semibold text-zinc-100">
          Your rooms
        </h2>

        {roomsQuery.isPending ? <LoadingState label="Loading your rooms" /> : null}

        {roomsQuery.isError ? (
          <ErrorState
            title="Could not load your rooms"
            description="Please try again in a moment."
          />
        ) : null}

        {roomsQuery.isSuccess && roomsQuery.data.length === 0 ? (
          <EmptyState
            title="No rooms yet"
            description="Create a room on the left, or join one with an invite code."
          />
        ) : null}

        {roomsQuery.isSuccess && roomsQuery.data.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {roomsQuery.data.map((room) => (
              <li key={room.id}>
                <RoomCard room={room} />
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section aria-labelledby="recent-listening-heading" className="flex flex-col gap-3">
        <h2 id="recent-listening-heading" className="text-base font-semibold text-zinc-100">
          Recently played
        </h2>

        {recentListening.isPending ? <LoadingState label="Loading your listening history" /> : null}

        {recentListening.isError ? (
          <ErrorState
            title="Could not load your listening history"
            description="Please try again in a moment."
          />
        ) : null}

        {recentListening.isSuccess && recentListening.entries.length === 0 ? (
          <EmptyState
            title="Nothing played yet"
            description="Tracks you listen to in a room will show up here."
          />
        ) : null}

        {recentListening.isSuccess && recentListening.entries.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {recentListening.entries.slice(0, 6).map((entry) => {
              const track = recentTracks[entry.trackId];
              return (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-zinc-100">
                      {track?.title ?? entry.trackTitle ?? "Audius track"}
                    </span>
                    <span className="block truncate text-xs text-zinc-500">
                      {track?.artist ? `${track.artist} · ` : ""}
                      {formatRelativeTime(entry.startedAt)}
                      <TrackSourceLink track={track} prefix=" · " />
                    </span>
                  </span>
                  {entry.endedAt === null ? (
                    <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300">
                      Listening now
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
