import type { QueueSnapshot } from "@togethertune/shared";

import type { QueueRawEntry, QueueRawSnapshot } from "./types";

function optionalString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function parseQueueSnapshot(raw: unknown): QueueSnapshot | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const snapshot = raw as {
    revision?: unknown;
    entries?: unknown;
    updated_by_name?: unknown;
    updated_at?: unknown;
  };
  if (
    typeof snapshot.revision !== "number" ||
    !Number.isInteger(snapshot.revision) ||
    snapshot.revision < 0
  ) {
    return null;
  }
  if (!Array.isArray(snapshot.entries)) {
    return null;
  }
  const entries: QueueSnapshot["entries"] = [];
  for (const item of snapshot.entries) {
    if (!item || typeof item !== "object") {
      return null;
    }
    const entry = item as QueueRawEntry;
    if (typeof entry.id !== "string" || entry.id.length === 0) {
      return null;
    }
    if (
      typeof entry.position !== "number" ||
      !Number.isInteger(entry.position) ||
      entry.position < 1
    ) {
      return null;
    }
    if (typeof entry.track_id !== "string" || entry.track_id.length === 0) {
      return null;
    }
    if (typeof entry.created_at !== "string" || entry.created_at.length === 0) {
      return null;
    }
    entries.push({
      id: entry.id,
      position: entry.position,
      trackId: entry.track_id,
      addedBy: optionalString(entry.added_by),
      addedByName: optionalString(entry.added_by_name),
      createdAt: entry.created_at,
    });
  }
  return {
    revision: snapshot.revision,
    entries,
    updatedByName: optionalString(snapshot.updated_by_name),
    updatedAt: optionalString(snapshot.updated_at),
  };
}
