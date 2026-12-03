import { requireSupabaseClient } from "../../lib/supabase";

import type { ServerPlaybackRow, UpdatePlaybackArgs } from "./types";

export class PlaybackApiError extends Error {}

function toApiError(error: unknown): PlaybackApiError {
  const raw =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: string }).message)
      : error instanceof Error
        ? error.message
        : "Something went wrong.";
  return new PlaybackApiError(raw);
}

export async function getRoomPlayback(roomId: string): Promise<ServerPlaybackRow> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("get_room_playback", { p_room_id: roomId });
  if (error) {
    throw toApiError(error);
  }
  // `get_room_playback` is declared `returns table (...)`, so PostgREST returns
  // an array even though the function yields exactly one baseline row.
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new PlaybackApiError("The playback state was not found.");
  }
  return row as ServerPlaybackRow;
}

export async function updateRoomPlayback(args: UpdatePlaybackArgs): Promise<ServerPlaybackRow> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("update_room_playback", {
    p_room_id: args.roomId,
    p_expected_revision: args.expectedRevision,
    p_status: args.status,
    p_track_id: args.trackId,
    p_position_ms: args.positionMs,
    p_seek: args.seek,
  });
  if (error) {
    throw toApiError(error);
  }
  return data as unknown as ServerPlaybackRow;
}
