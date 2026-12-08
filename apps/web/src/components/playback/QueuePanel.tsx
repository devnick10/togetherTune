import { MAX_QUEUE_ENTRIES, moveQueueEntry, sortQueueEntries } from "@togethertune/shared";
import type { QueueSnapshot } from "@togethertune/shared";

import { getDefaultMusicProvider, resolveMusicTrack } from "../../features/music/registry";

const BROWSE_TRACKS = getDefaultMusicProvider().browse();

type QueuePanelProps = {
  snapshot: QueueSnapshot | null;
  isPending: boolean;
  error: string | null;
  isLive: boolean;
  onEnqueue: (trackId: string) => void;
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
  onRemove,
  onReorder,
  onResync,
}: QueuePanelProps) {
  if (isPending) {
    return (
      <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
        <p className="text-sm text-zinc-400">Loading queue…</p>
      </section>
    );
  }

  const entries = snapshot ? sortQueueEntries(snapshot.entries) : [];
  const isFull = snapshot ? snapshot.entries.length >= MAX_QUEUE_ENTRIES : false;

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-zinc-100">Shared queue</h3>
        <div className="flex items-center gap-3">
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
        <ol className="flex flex-col gap-1.5">
          {entries.map((entry, index) => {
            const track = resolveMusicTrack(entry.trackId);
            const upOrder = moveQueueEntry(entries, entry.id, -1);
            const downOrder = moveQueueEntry(entries, entry.id, 1);
            return (
              <li
                key={entry.id}
                className="flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2"
              >
                <span className="w-5 shrink-0 text-right text-xs tabular-nums text-zinc-600">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-zinc-100">
                  {track?.title ?? "Unknown track"}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => upOrder && onReorder(upOrder.map((item) => item.id))}
                    disabled={!upOrder}
                    aria-label={`Move ${track?.title ?? "track"} up`}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => downOrder && onReorder(downOrder.map((item) => item.id))}
                    disabled={!downOrder}
                    aria-label={`Move ${track?.title ?? "track"} down`}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(entry.id)}
                    aria-label={`Remove ${track?.title ?? "track"} from queue`}
                    className="rounded-md px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-red-950/50 hover:text-red-300"
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex flex-col gap-2 border-t border-zinc-800 pt-3">
        <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
          Add to queue
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {BROWSE_TRACKS.map((candidate) => (
            <button
              key={candidate.catalogKey}
              type="button"
              onClick={() => onEnqueue(candidate.catalogKey)}
              disabled={isFull}
              className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-left transition-colors hover:border-violet-700 hover:bg-violet-950/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="truncate text-xs text-zinc-100">{candidate.title}</span>
              <span className="shrink-0 text-[11px] text-violet-400">+ Add</span>
            </button>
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
