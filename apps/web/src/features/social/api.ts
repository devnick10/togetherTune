import { requireSupabaseClient } from "../../lib/supabase";

import {
  parseFriendship,
  parseFriendships,
  parseNotifications,
  parseRecentListening,
} from "./state";
import type {
  AppNotification,
  Friendship,
  ProfileSearchResult,
  RecentListeningEntry,
} from "./types";

export class SocialApiError extends Error {}

function toApiError(error: unknown): SocialApiError {
  const raw =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: string }).message)
      : error instanceof Error
        ? error.message
        : "Something went wrong.";
  return new SocialApiError(raw);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

export async function listFriendships(): Promise<Friendship[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("list_friendships");
  if (error) {
    throw toApiError(error);
  }
  return parseFriendships(data);
}

export async function requestFriend(addresseeId: string): Promise<Friendship> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("request_friend", {
    p_addressee_id: addresseeId,
  });
  if (error) {
    throw toApiError(error);
  }
  return parseFriendship(data);
}

export async function respondToFriendRequest(
  friendshipId: string,
  accept: boolean,
): Promise<Friendship> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("respond_to_friend_request", {
    p_friendship_id: friendshipId,
    p_accept: accept,
  });
  if (error) {
    throw toApiError(error);
  }
  return parseFriendship(data);
}

export async function cancelFriendRequest(friendshipId: string): Promise<Friendship> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("cancel_friend_request", {
    p_friendship_id: friendshipId,
  });
  if (error) {
    throw toApiError(error);
  }
  return parseFriendship(data);
}

export async function listNotifications(): Promise<AppNotification[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("list_notifications");
  if (error) {
    throw toApiError(error);
  }
  return parseNotifications(data);
}

export async function markNotificationsRead(ids: string[]): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.rpc("mark_notifications_read", { p_ids: ids });
  if (error) {
    throw toApiError(error);
  }
}

export async function markAllNotificationsRead(): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.rpc("mark_all_notifications_read");
  if (error) {
    throw toApiError(error);
  }
}

export async function listRecentListening(): Promise<RecentListeningEntry[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("list_recent_listening");
  if (error) {
    throw toApiError(error);
  }
  return parseRecentListening(data);
}

export async function searchProfiles(usernameQuery: string): Promise<ProfileSearchResult[]> {
  const query = usernameQuery.trim().toLowerCase();
  if (query.length === 0) {
    return [];
  }
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from("profiles")
    .select("id,username,display_name,avatar_url")
    .ilike("username", `%${escapeLike(query)}%`)
    .order("username", { ascending: true })
    .limit(8);
  if (error) {
    throw toApiError(error);
  }
  return (data ?? []) as unknown as ProfileSearchResult[];
}
