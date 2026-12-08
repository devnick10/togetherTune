import type { PlaylistSnapshot } from "@togethertune/shared";

import { requireSupabaseClient } from "../../lib/supabase";
import { parsePlaylistSnapshot } from "./state";

export class PlaylistApiError extends Error {}

function toApiError(error: unknown): PlaylistApiError {
  const raw =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: string }).message)
      : error instanceof Error
        ? error.message
        : "Something went wrong.";
  return new PlaylistApiError(raw);
}

async function rpcJson(name: string, args: Record<string, unknown>): Promise<PlaylistSnapshot> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc(name, args);
  if (error) {
    throw toApiError(error);
  }
  const parsed = parsePlaylistSnapshot(data);
  if (!parsed) {
    throw new PlaylistApiError("The playlist response was malformed.");
  }
  return parsed;
}

export function getRoomPlaylists(roomId: string): Promise<PlaylistSnapshot> {
  return rpcJson("get_room_playlists", { p_room_id: roomId });
}

export function createPlaylist(
  roomId: string,
  expectedRevision: number,
  name: string,
): Promise<PlaylistSnapshot> {
  return rpcJson("create_playlist", {
    p_room_id: roomId,
    p_expected_revision: expectedRevision,
    p_name: name,
  });
}

export function renamePlaylist(
  roomId: string,
  expectedRevision: number,
  playlistId: string,
  name: string,
): Promise<PlaylistSnapshot> {
  return rpcJson("rename_playlist", {
    p_room_id: roomId,
    p_expected_revision: expectedRevision,
    p_playlist_id: playlistId,
    p_name: name,
  });
}

export function deletePlaylist(
  roomId: string,
  expectedRevision: number,
  playlistId: string,
): Promise<PlaylistSnapshot> {
  return rpcJson("delete_playlist", {
    p_room_id: roomId,
    p_expected_revision: expectedRevision,
    p_playlist_id: playlistId,
  });
}

export function addPlaylistTrack(
  roomId: string,
  expectedRevision: number,
  playlistId: string,
  provider: string,
  catalogKey: string,
): Promise<PlaylistSnapshot> {
  return rpcJson("add_playlist_track", {
    p_room_id: roomId,
    p_expected_revision: expectedRevision,
    p_playlist_id: playlistId,
    p_provider: provider,
    p_catalog_key: catalogKey,
  });
}

export function removePlaylistTrack(
  roomId: string,
  expectedRevision: number,
  playlistId: string,
  trackId: string,
): Promise<PlaylistSnapshot> {
  return rpcJson("remove_playlist_track", {
    p_room_id: roomId,
    p_expected_revision: expectedRevision,
    p_playlist_id: playlistId,
    p_track_id: trackId,
  });
}

export function reorderPlaylistTracks(
  roomId: string,
  expectedRevision: number,
  playlistId: string,
  orderedTrackIds: string[],
): Promise<PlaylistSnapshot> {
  return rpcJson("reorder_playlist_tracks", {
    p_room_id: roomId,
    p_expected_revision: expectedRevision,
    p_playlist_id: playlistId,
    p_ordered_ids: orderedTrackIds,
  });
}
