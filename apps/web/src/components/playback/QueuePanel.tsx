import {
  MAX_QUEUE_ENTRIES,
  moveQueueEntry,
  moveQueueEntryTo,
  sortQueueEntries,
} from "@togethertune/shared";
import type { QueueSnapshot } from "@togethertune/shared";
import { useState, type DragEvent } from "react";

import { getDefaultMusicProvider } from "../../features/music/registry";
import { useMusicTracks } from "../../features/music/useMusicTracks";
import { AudiusSearch } from "../music/AudiusSearch";
import { TrackSourceLink } from "../music/TrackSourceLink";

const BROWSE_TRACKS = getDefaultMusicProvider().browse();

type QueuePanelProps = {
  snapshot: QueueSnapshot | null;
  isPending: boolean;
  error: string | null;
  isLive: boolean;
  onEnqueue: (trackId: string) => void;
  onEnqueueNext: (trackId: string) => void;
  onPlayNow: (trackId: string) => void;
  onRemove: (entryId: string) => void;
  onReorder: (orderedEntryIds: string[]) => void;
  onResync: () => void;
};

export function QueuePanel({
  snapshot,
  isPending,
  error,
  isLive,
  onEnqueue,
  onEnqueueNext,
  onPlayNow,
  onRemove,
  onReorder,
  onResync,
}: QueuePanelProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const resolvedTracks = useMusicTracks(snapshot?.entries.map((entry) => entry.trackId) ?? []);

  if (isPending) {
    return (
      <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
        <p className="text-sm text-zinc-400">Loading queue…</p>
      </section>
    );
  }

  const entries = snapshot ? sortQueueEntries(snapshot.entries) : [];
  const isFull = snapshot ? snapshot.entries.length >= MAX_QUEUE_ENTRIES : false;

  const handleDragStart = (event: DragEvent<HTMLSpanElement>, entryId: string) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", entryId);
    setDraggingId(entryId);
  };

  const handleDrop = (event: DragEvent<HTMLLIElement>, targetId: string) => {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData("text/plain") || draggingId;
    const next = sourceId ? moveQueueEntryTo(entries, sourceId, targetId) : null;
    if (next) {
      onReorder(next.map((item) => item.id));
    }
    setDraggingId(null);
    setDragOverId(null);
  };

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-sm font-semibold text-zinc-100">Shared queue</h3>
          {snapshot?.updatedByName ? (
            <p className="truncate text-[11px] text-zinc-500" aria-live="polite">
              Last change by {snapshot.updatedByName}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-[11px] tabular-nums text-zinc-600">
            {entries.length} {entries.length === 1 ? "track" : "tracks"}
          </span>
          <span
            className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              isLive ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-500"
            }`}
            role="status"
            aria-label={isLive ? "Queue live" : "Queue reconnecting"}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${isLive ? "bg-emerald-400" : "bg-zinc-600"}`}
            />
            {isLive ? "Live" : "Sync"}
          </span>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col gap-2 rounded-md border border-amber-900/60 bg-amber-950/30 p-3">
          <p className="text-sm text-amber-300">{error}</p>
          <div>
            <button
              type="button"
              onClick={onResync}
              className="rounded-md bg-amber-600/20 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-600/30"
            >
              Retry sync
            </button>
          </div>
        </div>
      ) : null}

      {entries.length === 0 ? (
        <p className="text-xs text-zinc-400">The queue is empty. Add a track below.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {entries.length > 1 ? (
            <p className="text-[11px] text-zinc-500">
              Drag rows or use the arrow buttons to reorder.
            </p>
          ) : null}
          <ol className="flex flex-col gap-1.5">
            {entries.map((entry, index) => {
              const track = resolvedTracks[entry.trackId];
              const title = track?.title ?? "Unknown track";
              const upOrder = moveQueueEntry(entries, entry.id, -1);
              const downOrder = moveQueueEntry(entries, entry.id, 1);
              const isDragging = draggingId === entry.id;
              const isDragOver = dragOverId === entry.id && !isDragging;
              return (
                <li
                  key={entry.id}
                  onDragOver={(event) => {
                    if (!draggingId) {
                      return;
                    }
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    setDragOverId(entry.id);
                  }}
                  onDragLeave={() => {
                    setDragOverId((current) => (current === entry.id ? null : current));
                  }}
                  onDrop={(event) => handleDrop(event, entry.id)}
                  className={`flex flex-wrap items-center gap-2 rounded-md border bg-zinc-950/60 px-3 py-2 transition-colors ${
                    isDragging
                      ? "border-zinc-700 opacity-60"
                      : isDragOver
                        ? "border-violet-600 bg-violet-950/30"
                        : "border-zinc-800"
                  }`}
                >
                  {entries.length > 1 ? (
                    <span
                      draggable
                      onDragStart={(event) => handleDragStart(event, entry.id)}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDragOverId(null);
                      }}
                      title="Drag to reorder"
                      aria-hidden="true"
                      className="cursor-grab select-none text-zinc-600 active:cursor-grabbing"
                    >
                      ⠿
                    </span>
                  ) : (
                    <span className="w-3" aria-hidden="true" />
                  )}
                  <span className="w-5 shrink-0 text-right text-xs tabular-nums text-zinc-600">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block truncate text-sm text-zinc-100">{title}</span>
                    <span className="block truncate text-[11px] text-zinc-500">
                      {track?.artist ? `${track.artist} · ` : ""}
                      {entry.addedByName ? `Added by ${entry.addedByName}` : "Added by unknown"}
                      <TrackSourceLink track={track} prefix=" · " />
                    </span>
                  </span>
                  <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => onPlayNow(entry.trackId)}
                      aria-label={`Play ${title} now`}
                      className="rounded-md px-2 py-1 text-xs text-violet-300 transition-colors hover:bg-violet-950/50 hover:text-violet-200"
                    >
                      Play now
                    </button>
                    <button
                      type="button"
                      onClick={() => upOrder && onReorder(upOrder.map((item) => item.id))}
                      disabled={!upOrder}
                      aria-label={`Move ${title} up`}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => downOrder && onReorder(downOrder.map((item) => item.id))}
                      disabled={!downOrder}
                      aria-label={`Move ${title} down`}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemove(entry.id)}
                      aria-label={`Remove ${title} from queue`}
                      className="rounded-md px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-red-950/50 hover:text-red-300"
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-zinc-800 pt-3">
        <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
          Add to queue
        </p>
        <AudiusSearch
          onPick={(track) => onEnqueue(track.catalogKey)}
          actionLabel={(track) => `Add ${track.title} to queue`}
          disabled={isFull}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {BROWSE_TRACKS.map((candidate) => (
            <div
              key={candidate.catalogKey}
              className="flex flex-col gap-2 rounded-md border border-zinc-800 bg-zinc-950/60 p-2"
            >
              <span className="truncate text-xs text-zinc-100">{candidate.title}</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => onEnqueueNext(candidate.catalogKey)}
                  disabled={isFull}
                  aria-label={`Play ${candidate.title} next in queue`}
                  className="flex-1 rounded-md border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300 transition-colors hover:border-violet-700 hover:text-violet-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Play next
                </button>
                <button
                  type="button"
                  onClick={() => onEnqueue(candidate.catalogKey)}
                  disabled={isFull}
                  aria-label={`Add ${candidate.title} to queue`}
                  className="flex-1 rounded-md px-2 py-1 text-[11px] text-violet-400 transition-colors hover:bg-violet-950/40 hover:text-violet-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  + Add
                </button>
              </div>
            </div>
          ))}
        </div>
        {isFull ? (
          <p className="text-[11px] text-zinc-500">
            The queue is full ({MAX_QUEUE_ENTRIES} tracks).
          </p>
        ) : null}
      </div>
    </section>
  );
}
