import { MAX_CHAT_MESSAGE_LENGTH, ROOM_FEED_RETENTION, SONG_REACTIONS } from "@togethertune/shared";
import type { SongReaction } from "@togethertune/shared";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { useMusicTracks } from "../../features/music/useMusicTracks";
import { formatRelativeTime } from "../../features/social/state";
import { useRoomSocial } from "../../features/roomSocial/useRoomSocial";
import { activityDescription, roomFeedActorName } from "../../features/roomSocial/state";
import { TrackSourceLink } from "../music/TrackSourceLink";
import { Button } from "../ui/Button";

const REACTION_LABELS: Record<SongReaction, string> = {
  like: "Like",
  dislike: "Dislike",
  replay: "Replay",
};

type RoomSocialPanelProps = {
  roomId: string;
  currentUserId?: string;
};

export function RoomSocialPanel({ roomId, currentUserId }: RoomSocialPanelProps) {
  const {
    feed,
    tracks,
    reactions,
    hasMore,
    isPending,
    isLoadingMore,
    error,
    reactionError,
    isLive,
    controls,
  } = useRoomSocial(roomId);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [pendingReaction, setPendingReaction] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const resolvedTracks = useMusicTracks([
    ...tracks.map((track) => track.trackId),
    ...feed.map((item) => item.trackId),
  ]);

  const selectedTrack =
    tracks.find((track) => track.trackId === selectedTrackId) ?? tracks[0] ?? null;
  const selectedResolved = selectedTrack ? resolvedTracks[selectedTrack.trackId] : null;
  const selectedTitle = selectedResolved?.title ?? selectedTrack?.title ?? "Audius track";
  const selectedArtist = selectedResolved?.artist ?? selectedTrack?.artist ?? null;
  const chronologicalFeed = useMemo(() => [...feed].reverse(), [feed]);
  const trimmedMessage = message.trim();

  useEffect(() => {
    if (selectedTrackId && !tracks.some((track) => track.trackId === selectedTrackId)) {
      setSelectedTrackId(null);
    }
  }, [selectedTrackId, tracks]);

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trimmedMessage || isSending) {
      return;
    }
    setIsSending(true);
    const sent = await controls.send(trimmedMessage);
    setIsSending(false);
    if (sent) {
      setMessage("");
    }
  }

  async function handleReaction(trackId: string, reaction: SongReaction) {
    const key = `${trackId}:${reaction}`;
    setPendingReaction(key);
    await controls.toggleReaction(trackId, reaction);
    setPendingReaction(null);
  }

  return (
    <section
      aria-labelledby="room-social-heading"
      className="flex min-w-0 flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/60 p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="room-social-heading" className="text-sm font-semibold text-zinc-100">
            Room chat & activity
          </h2>
          <p className="text-[11px] text-zinc-500">
            Keep the latest {ROOM_FEED_RETENTION} messages and activity items per room.
          </p>
        </div>
        <span
          className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
            isLive ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-500"
          }`}
          role="status"
          aria-label={isLive ? "Room chat live" : "Room chat reconnecting"}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${isLive ? "bg-emerald-400" : "bg-zinc-600"}`}
          />
          {isLive ? "Live" : "Sync"}
        </span>
      </div>

      {error ? (
        <div className="flex flex-col gap-2 rounded-md border border-amber-900/60 bg-amber-950/30 p-3">
          <p className="text-sm text-amber-300">{error}</p>
          <div>
            <button
              type="button"
              onClick={controls.resync}
              className="rounded-md bg-amber-600/20 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-600/30"
            >
              Retry sync
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 rounded-md border border-zinc-800 bg-zinc-950/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            Song reactions
          </h3>
          {tracks.length > 0 ? (
            <label className="flex min-w-0 items-center gap-2 text-xs text-zinc-400">
              React to track
              <select
                aria-label="React to track"
                value={selectedTrack?.trackId ?? ""}
                onChange={(event) => setSelectedTrackId(event.target.value)}
                className="max-w-48 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
              >
                {tracks.map((track) => (
                  <option key={track.trackId} value={track.trackId}>
                    {resolvedTracks[track.trackId]?.title ?? track.title ?? "Audius track"}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        {selectedTrack ? (
          <div className="flex flex-col gap-2">
            <div
              role="group"
              aria-label={`Reactions for ${selectedTitle}`}
              className="flex flex-wrap gap-2"
            >
              {SONG_REACTIONS.map((reaction) => {
                const summary = reactions.find(
                  (item) => item.trackId === selectedTrack.trackId && item.reaction === reaction,
                );
                const pressed = summary?.reacted ?? false;
                const count = summary?.count ?? 0;
                const pending = pendingReaction === `${selectedTrack.trackId}:${reaction}`;
                return (
                  <button
                    key={reaction}
                    type="button"
                    aria-label={`${REACTION_LABELS[reaction]} ${selectedTitle}`}
                    aria-pressed={pressed}
                    disabled={pendingReaction !== null}
                    onClick={() => void handleReaction(selectedTrack.trackId, reaction)}
                    className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      pressed
                        ? "border-violet-600 bg-violet-950/60 text-violet-200"
                        : "border-zinc-700 text-zinc-300 hover:border-violet-700 hover:text-violet-200"
                    }`}
                  >
                    <span>{REACTION_LABELS[reaction]}</span>
                    <span className="tabular-nums text-[11px] text-zinc-400">{count}</span>
                    {pending ? <span className="sr-only">updating</span> : null}
                  </button>
                );
              })}
            </div>
            <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
              {selectedArtist ? <span>{selectedArtist}</span> : null}
              <span>{selectedTrack.sources.join(" · ")}</span>
              <TrackSourceLink track={selectedResolved} />
            </p>
          </div>
        ) : (
          <p className="text-xs text-zinc-400">
            Start playback, queue a track, or add one to a playlist to react.
          </p>
        )}

        {reactionError ? (
          <div className="flex flex-col gap-2 rounded-md border border-amber-900/60 bg-amber-950/30 p-2">
            <p className="text-xs text-amber-300">{reactionError}</p>
            <div>
              <button
                type="button"
                onClick={controls.resync}
                className="rounded-md bg-amber-600/20 px-2 py-1 text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-600/30"
              >
                Retry reactions
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        {hasMore ? (
          <div>
            <button
              type="button"
              onClick={controls.loadOlder}
              disabled={isLoadingMore}
              className="rounded-md border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoadingMore ? "Loading older…" : "Load older"}
            </button>
          </div>
        ) : null}

        {isPending && feed.length === 0 ? (
          <p className="text-xs text-zinc-400">Loading room chat…</p>
        ) : feed.length === 0 ? (
          <p className="text-xs text-zinc-400">
            No messages yet. Say hello, or make a room change to see activity.
          </p>
        ) : (
          <ol
            aria-label="Room chat and activity"
            className="flex max-h-96 flex-col gap-2 overflow-y-auto pr-1"
          >
            {chronologicalFeed.map((item) => {
              if (item.kind === "activity") {
                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-center gap-2 px-2 py-1 text-center"
                  >
                    <span
                      aria-hidden="true"
                      className="h-1 w-1 shrink-0 rounded-full bg-zinc-600"
                    />
                    <span className="text-[11px] text-zinc-500">
                      {activityDescription(
                        item,
                        item.trackId ? resolvedTracks[item.trackId]?.title : null,
                      )}
                    </span>
                    <time
                      dateTime={item.createdAt}
                      title={new Date(item.createdAt).toLocaleString()}
                      className="shrink-0 text-[10px] text-zinc-600"
                    >
                      {formatRelativeTime(item.createdAt)}
                    </time>
                  </li>
                );
              }

              const ownMessage = item.actorId === currentUserId;
              return (
                <li
                  key={item.id}
                  className={`flex ${ownMessage ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`flex max-w-[85%] flex-col gap-1 rounded-lg border px-3 py-2 ${
                      ownMessage
                        ? "border-violet-800 bg-violet-950/40"
                        : "border-zinc-800 bg-zinc-950/60"
                    }`}
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="text-[11px] font-medium text-zinc-300">
                        {ownMessage ? "You" : roomFeedActorName(item)}
                      </span>
                      <time
                        dateTime={item.createdAt}
                        title={new Date(item.createdAt).toLocaleString()}
                        className="text-[10px] text-zinc-600"
                      >
                        {formatRelativeTime(item.createdAt)}
                      </time>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm text-zinc-100">
                      {item.body}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <form
        onSubmit={handleSend}
        className="flex flex-col gap-2 border-t border-zinc-800 pt-3 sm:flex-row sm:items-end"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="room-message" className="text-sm font-medium text-zinc-200">
            Message
          </label>
          <input
            id="room-message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={MAX_CHAT_MESSAGE_LENGTH}
            autoComplete="off"
            placeholder="Message the room"
            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
          <p className="text-[11px] text-zinc-600">
            {trimmedMessage.length}/{MAX_CHAT_MESSAGE_LENGTH}
          </p>
        </div>
        <Button type="submit" isLoading={isSending} disabled={!trimmedMessage} className="shrink-0">
          Send
        </Button>
      </form>
    </section>
  );
}
