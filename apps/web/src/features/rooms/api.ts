import { requireSupabaseClient } from "../../lib/supabase";

import type { Room, RoomMember, RoomSummary } from "./types";

export class RoomApiError extends Error {}

function toApiError(error: unknown): RoomApiError {
  const raw =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: string }).message)
      : error instanceof Error
        ? error.message
        : "Something went wrong.";
  return new RoomApiError(raw);
}

export async function createRoom(name: string): Promise<Room> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("create_room", { p_name: name });
  if (error) {
    throw toApiError(error);
  }
  return data as unknown as Room;
}

export async function listMyRooms(): Promise<RoomSummary[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("list_my_rooms");
  if (error) {
    throw toApiError(error);
  }
  return (data ?? []) as unknown as RoomSummary[];
}

export async function getRoom(roomId: string): Promise<Room | null> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from("rooms")
    .select("id,name,created_by,status,max_members,created_at,updated_at")
    .eq("id", roomId)
    .maybeSingle();
  if (error) {
    throw toApiError(error);
  }
  return (data ?? null) as unknown as Room | null;
}

export async function listRoomMembers(roomId: string): Promise<RoomMember[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from("room_members")
    .select("room_id,user_id,role,joined_at,left_at,profiles(id,username,display_name,avatar_url)")
    .eq("room_id", roomId)
    .is("left_at", null)
    .order("joined_at", { ascending: true });
  if (error) {
    throw toApiError(error);
  }
  return (data ?? []) as unknown as RoomMember[];
}

export async function createInvite(roomId: string, ttlHours = 168): Promise<string> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("create_invite", {
    p_room_id: roomId,
    p_ttl_hours: ttlHours,
  });
  if (error) {
    throw toApiError(error);
  }
  return data as unknown as string;
}

export async function redeemInvite(code: string): Promise<string> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc("redeem_invite", { p_token: code });
  if (error) {
    throw toApiError(error);
  }
  return data as unknown as string;
}

export async function leaveRoom(roomId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.rpc("leave_room", { p_room_id: roomId });
  if (error) {
    throw toApiError(error);
  }
}
