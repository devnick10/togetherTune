import type { QueueSnapshot } from "@togethertune/shared";

import { requireSupabaseClient } from "../../lib/supabase";
import { parseQueueSnapshot } from "./state";

export class QueueApiError extends Error {}

function toApiError(error: unknown): QueueApiError {
  const raw =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: string }).message)
      : error instanceof Error
        ? error.message
        : "Something went wrong.";
  return new QueueApiError(raw);
}

async function rpcJson(name: string, args: Record<string, unknown>): Promise<QueueSnapshot> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc(name, args);
  if (error) {
    throw toApiError(error);
  }
  const parsed = parseQueueSnapshot(data);
  if (!parsed) {
    throw new QueueApiError("The queue response was malformed.");
  }
  return parsed;
}

export function getRoomQueue(roomId: string): Promise<QueueSnapshot> {
  return rpcJson("get_room_queue", { p_room_id: roomId });
}

export function enqueueTrack(
  roomId: string,
  expectedRevision: number,
  trackId: string,
): Promise<QueueSnapshot> {
  return rpcJson("enqueue_track", {
    p_room_id: roomId,
    p_expected_revision: expectedRevision,
    p_track_id: trackId,
  });
}

export function enqueueTrackNext(
  roomId: string,
  expectedRevision: number,
  trackId: string,
): Promise<QueueSnapshot> {
  return rpcJson("enqueue_track_next", {
    p_room_id: roomId,
    p_expected_revision: expectedRevision,
    p_track_id: trackId,
  });
}

export function removeQueueEntry(
  roomId: string,
  expectedRevision: number,
  entryId: string,
): Promise<QueueSnapshot> {
  return rpcJson("remove_queue_entry", {
    p_room_id: roomId,
    p_expected_revision: expectedRevision,
    p_entry_id: entryId,
  });
}

export function reorderQueue(
  roomId: string,
  expectedRevision: number,
  orderedEntryIds: string[],
): Promise<QueueSnapshot> {
  return rpcJson("reorder_queue", {
    p_room_id: roomId,
    p_expected_revision: expectedRevision,
    p_ordered_ids: orderedEntryIds,
  });
}
