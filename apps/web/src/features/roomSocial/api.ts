import { ROOM_FEED_PAGE_SIZE } from "@togethertune/shared";
import type { SongReaction } from "@togethertune/shared";

import { requireSupabaseClient } from "../../lib/supabase";
import { parseRoomFeed, parseRoomReactableTracks, parseRoomSongReactions } from "./state";
import type { RoomFeedItem, RoomReactableTrack, RoomSongReactionSummary } from "./types";

export class RoomSocialApiError extends Error {}

function toApiError(error: unknown): RoomSocialApiError {
  const raw =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: string }).message)
      : error instanceof Error
        ? error.message
        : "Something went wrong.";
  return new RoomSocialApiError(raw);
}

export interface RoomFeedCursor {
  createdAt: string;
  id: string;
}

export async function listRoomFeed(
  roomId: string,
  cursor?: RoomFeedCursor,
  limit = ROOM_FEED_PAGE_SIZE,
): Promise<RoomFeedItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("list_room_feed", {
    p_room_id: roomId,
    p_before_created_at: cursor?.createdAt ?? null,
    p_before_id: cursor?.id ?? null,
    p_limit: limit,
  });
  if (error) {
    throw toApiError(error);
  }
  return parseRoomFeed(data);
}

export async function sendRoomMessage(roomId: string, body: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.rpc("send_room_message", {
    p_room_id: roomId,
    p_body: body,
  });
  if (error) {
    throw toApiError(error);
  }
}

export async function listRoomReactableTracks(roomId: string): Promise<RoomReactableTrack[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("list_room_reactable_tracks", {
    p_room_id: roomId,
  });
  if (error) {
    throw toApiError(error);
  }
  return parseRoomReactableTracks(data);
}

export async function listRoomSongReactions(roomId: string): Promise<RoomSongReactionSummary[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("list_room_song_reactions", {
    p_room_id: roomId,
  });
  if (error) {
    throw toApiError(error);
  }
  return parseRoomSongReactions(data);
}

export async function toggleRoomSongReaction(
  roomId: string,
  trackId: string,
  reaction: SongReaction,
): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.rpc("toggle_room_song_reaction", {
    p_room_id: roomId,
    p_track_id: trackId,
    p_reaction: reaction,
  });
  if (error) {
    throw toApiError(error);
  }
}
