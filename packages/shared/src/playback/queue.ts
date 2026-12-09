export interface QueueEntry {
  id: string;
  position: number;
  trackId: string;
  addedBy: string | null;
  addedByName: string | null;
  createdAt: string;
}

export interface QueueSnapshot {
  revision: number;
  entries: QueueEntry[];
  updatedByName: string | null;
  updatedAt: string | null;
}

export const MAX_QUEUE_ENTRIES = 50;

export function sortQueueEntries(entries: readonly QueueEntry[]): QueueEntry[] {
  return [...entries].sort((a, b) => {
    if (a.position !== b.position) {
      return a.position - b.position;
    }
    const byCreated = a.createdAt.localeCompare(b.createdAt);
    if (byCreated !== 0) {
      return byCreated;
    }
    return a.id.localeCompare(b.id);
  });
}

export function orderedEntryIds(entries: readonly QueueEntry[]): string[] {
  return sortQueueEntries(entries).map((entry) => entry.id);
}

/**
 * The queue entry that should play next: the entry after the one matching
 * currentTrackId, wrapping to the first entry when the playing track is last or
 * absent from the queue. Returns the first entry when nothing is playing, and
 * null only for an empty queue. Playback itself is authoritative; this is a
 * "wishlist" pointer only, and removing a playing entry never affects playback.
 */
export function nextQueueEntry(
  entries: readonly QueueEntry[],
  currentTrackId: string | null | undefined,
): QueueEntry | null {
  const ordered = sortQueueEntries(entries);
  if (ordered.length === 0) {
    return null;
  }
  if (!currentTrackId) {
    return ordered[0] ?? null;
  }
  const index = ordered.findIndex((entry) => entry.trackId === currentTrackId);
  if (index === -1) {
    return ordered[0] ?? null;
  }
  return ordered[(index + 1) % ordered.length] ?? null;
}

export function moveQueueEntry(
  entries: readonly QueueEntry[],
  entryId: string,
  delta: -1 | 1,
): QueueEntry[] | null {
  const ordered = sortQueueEntries(entries);
  const index = ordered.findIndex((entry) => entry.id === entryId);
  if (index === -1) {
    return null;
  }
  const target = index + delta;
  if (target < 0 || target >= ordered.length) {
    return null;
  }
  const next = [...ordered];
  const [moved] = next.splice(index, 1);
  if (!moved) {
    return null;
  }
  next.splice(target, 0, moved);
  return next;
}

export function moveQueueEntryTo(
  entries: readonly QueueEntry[],
  entryId: string,
  targetId: string,
): QueueEntry[] | null {
  const ordered = sortQueueEntries(entries);
  const sourceIndex = ordered.findIndex((entry) => entry.id === entryId);
  const targetIndex = ordered.findIndex((entry) => entry.id === targetId);
  if (sourceIndex === -1 || targetIndex === -1 || sourceIndex === targetIndex) {
    return null;
  }
  const next = [...ordered];
  const [moved] = next.splice(sourceIndex, 1);
  if (!moved) {
    return null;
  }
  next.splice(targetIndex, 0, moved);
  return next;
}
