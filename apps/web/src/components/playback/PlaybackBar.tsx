import { nextQueueEntry, SAMPLE_PROVIDER_ID } from "@togethertune/shared";
import { useEffect, useState } from "react";

import { getDefaultMusicProvider } from "../../features/music/registry";
import { useMusicTracks } from "../../features/music/useMusicTracks";
import { estimatedPosition, playbackSyncLabel } from "../../features/playback/state";
import { useRoomPlayback } from "../../features/playback/useRoomPlayback";
import { useRoomQueue } from "../../features/queue/useRoomQueue";
import { TrackSourceLink } from "../music/TrackSourceLink";
import { QueuePanel } from "./QueuePanel";

const BROWSE_TRACKS = getDefaultMusicProvider().browse();

function formatPosition(ms: number): string {
  const totalSeconds = ms <= 0 ? 0 : Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

type PlaybackBarProps = {
  roomId: string;
};

export function PlaybackBar({ roomId }: PlaybackBarProps) {
  const queue = useRoomQueue(roomId);
  const { state, error, isLive, controls, sync } = useRoomPlayback(roomId, {
    onTrackNaturalEnd: (currentTrackId) => {
      const next = nextQueueEntry(queue.snapshot?.entries ?? [], currentTrackId);
      if (!next) {
        return false;
      }
      controls.startTrack(next.trackId);
      return true;
    },
  });
  const [scrub, setScrub] = useState<number | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (state?.status !== "playing") {
      return;
    }
    const id = window.setInterval(() => setTick((tick) => tick + 1), 500);
    return () => window.clearInterval(id);
  }, [state?.status]);

  const resolvedTracks = useMusicTracks([state?.trackId]);
  const track = state?.trackId ? resolvedTracks[state.trackId] : null;
  const duration = track?.durationMs ?? 0;
  const estimated = state ? Math.round(estimatedPosition(state, Date.now(), track?.durationMs)) : 0;
  const shown = scrub !== null ? scrub : estimated;
  const isDragging = scrub !== null && state !== null;
  const trackOptions =
    track && !BROWSE_TRACKS.some((candidate) => candidate.catalogKey === track.catalogKey)
      ? [...BROWSE_TRACKS, track]
      : BROWSE_TRACKS;

  if (!state) {
    return (
      <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
        <p className="text-sm text-zinc-400">Loading playback…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="flex flex-col gap-3 rounded-lg border border-amber-900/60 bg-amber-950/30 p-4">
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
      </section>
    );
  }

  const isPlaying = state.status === "playing";
  const syncLabel = playbackSyncLabel(sync.driftMs);
  const playNext = queue.snapshot ? nextQueueEntry(queue.snapshot.entries, state.trackId) : null;

  return (
    <>
      <section className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">Room playback</h2>
          <span
            className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              isLive ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-500"
            }`}
            role="status"
            aria-label={isLive ? "Live" : "Reconnecting"}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${isLive ? "bg-emerald-400" : "bg-zinc-600"}`}
            />
            {isLive ? "Live" : "Reconnecting"}
          </span>
        </div>

        {state.status === "idle" || !state.trackId ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-zinc-400">No track playing. Choose a track to start.</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {BROWSE_TRACKS.map((candidate) => (
                <button
                  key={candidate.catalogKey}
                  type="button"
                  onClick={() => controls.startTrack(candidate.catalogKey)}
                  className="flex flex-col gap-0.5 rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-left transition-colors hover:border-violet-700 hover:bg-violet-950/30"
                >
                  <span className="text-sm text-zinc-100">{candidate.title}</span>
                  <span className="text-[11px] text-zinc-500">
                    {formatPosition(candidate.durationMs)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p aria-live="polite" className="truncate text-sm font-medium text-zinc-100">
                  {track?.title ?? "Unknown track"}
                </p>
                {track?.artist || track?.sourceUrl ? (
                  <p className="flex flex-wrap items-center gap-1.5 truncate text-[11px] text-zinc-500">
                    {track.artist ? <span className="truncate">{track.artist}</span> : null}
                    <TrackSourceLink track={track} />
                  </p>
                ) : null}
                {track && track.provider !== SAMPLE_PROVIDER_ID ? (
                  <p className="mt-1 text-[11px] text-amber-300/80">
                    Experimental provider: each listener plays their own official stream; sync may
                    vary under network or buffering conditions.
                  </p>
                ) : null}
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  isPlaying ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-400"
                }`}
              >
                {isPlaying ? "Playing" : "Paused"}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={isPlaying ? controls.pause : controls.play}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-600 text-white transition-colors hover:bg-violet-500"
              >
                {isPlaying ? (
                  <span className="flex h-3.5 w-3.5 items-center justify-center gap-0.5">
                    <span className="h-full w-1 rounded-sm bg-current" />
                    <span className="h-full w-1 rounded-sm bg-current" />
                  </span>
                ) : (
                  <svg viewBox="0 0 14 14" className="h-4 w-4 fill-current" aria-hidden="true">
                    <path d="M2.5 1.2a1 1 0 0 1 1.52-.85l9.1 5.8a1 1 0 0 1 0 1.7l-9.1 5.8a1 1 0 0 1-1.52-.85V1.2Z" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                onClick={() => playNext && controls.startTrack(playNext.trackId)}
                disabled={!playNext}
                aria-label="Play next queue track"
                title="Play next queue track"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-700 text-zinc-300 transition-colors hover:border-violet-700 hover:text-violet-300 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <svg viewBox="0 0 16 16" className="h-4 w-4 fill-current" aria-hidden="true">
                  <path d="M3 2.5a1 1 0 0 1 1.51-.86l8 5a1 1 0 0 1 0 1.72l-8 5A1 1 0 0 1 3 12.5v-10Z" />
                  <path d="M12.5 1.5h1.2a.8.8 0 0 1 .8.8v11a.8.8 0 0 1-.8.8h-1.2a.8.8 0 0 1-.8-.8v-11a.8.8 0 0 1 .8-.8Z" />
                </svg>
              </button>

              <input
                type="range"
                min={0}
                max={Math.max(duration, 1)}
                step={500}
                value={Math.min(shown, Math.max(duration, 1))}
                aria-label="Playback position"
                aria-valuetext={`${formatPosition(shown)} of ${formatPosition(duration)}`}
                disabled={isDragging ? false : !track}
                onChange={(event) => setScrub(Number(event.target.value))}
                onPointerDown={() => setScrub(estimated)}
                onPointerUp={() => {
                  if (scrub !== null) {
                    controls.seekTo(scrub);
                  }
                  setScrub(null);
                }}
                onKeyUp={() => {
                  if (scrub !== null) {
                    controls.seekTo(scrub);
                    setScrub(null);
                  }
                }}
                className="h-1.5 w-full cursor-pointer accent-violet-500"
              />

              <span className="shrink-0 text-xs tabular-nums text-zinc-400">
                {formatPosition(isDragging ? shown : estimated)} / {formatPosition(duration)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-zinc-400">
                Switch track
                <select
                  value={state.trackId}
                  onChange={(event) => controls.startTrack(event.target.value)}
                  className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                >
                  {trackOptions.map((candidate) => (
                    <option key={candidate.catalogKey} value={candidate.catalogKey}>
                      {candidate.title}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-center gap-3 text-[11px] tabular-nums text-zinc-600">
                {isPlaying && syncLabel ? (
                  <span
                    role="status"
                    aria-label={`Playback sync: ${syncLabel}`}
                    data-drift-ms={sync.driftMs ?? undefined}
                    title={`Healthy drift target ±${sync.toleranceMs / 1_000}s; local correction above ${
                      sync.correctionThresholdMs / 1_000
                    }s.`}
                    className={
                      syncLabel === "In sync"
                        ? "rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-300"
                        : "rounded-full bg-amber-500/10 px-2 py-0.5 text-amber-300"
                    }
                  >
                    {syncLabel}
                  </span>
                ) : null}
                <span>rev {state.revision}</span>
              </div>
            </div>
          </div>
        )}
      </section>

      <QueuePanel
        snapshot={queue.snapshot}
        isPending={queue.isPending}
        error={queue.error}
        isLive={queue.isLive}
        onEnqueue={queue.controls.enqueue}
        onEnqueueNext={queue.controls.enqueueNext}
        onPlayNow={controls.startTrack}
        onRemove={queue.controls.remove}
        onReorder={queue.controls.reorder}
        onResync={queue.controls.resync}
      />
    </>
  );
}
