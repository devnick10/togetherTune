import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { logOperationalEvent } from "../../lib/operationalLog";
import { acquireRealtimeChannel, releaseRealtimeChannel } from "../../lib/realtimeChannel";
import { getSupabaseClient } from "../../lib/supabase";
import { roomKeys } from "./keys";

/**
 * Keep the room header and member list in sync across sessions. Joining,
 * leaving, or closing a room now refreshes the affected queries without a
 * manual reload. The channel is private and authorized by room membership via
 * the shared `room:<id>` Realtime topic; row data is still filtered by RLS.
 */
export function useRoomRealtimeSync(roomId: string | undefined): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!roomId) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    let active = true;
    let channel: Awaited<ReturnType<typeof acquireRealtimeChannel>> = null;

    void acquireRealtimeChannel(
      client,
      `room:${roomId}`,
      { config: { private: true } },
      () => active,
    ).then((acquired) => {
      if (!acquired) {
        return;
      }
      channel = acquired;

      acquired
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "room_members", filter: `room_id=eq.${roomId}` },
          () => {
            void queryClient.invalidateQueries({ queryKey: roomKeys.members(roomId) });
          },
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
          () => {
            void queryClient.invalidateQueries({ queryKey: roomKeys.detail(roomId) });
            void queryClient.invalidateQueries({ queryKey: roomKeys.members(roomId) });
          },
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            void queryClient.invalidateQueries({ queryKey: roomKeys.detail(roomId) });
            void queryClient.invalidateQueries({ queryKey: roomKeys.members(roomId) });
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            logOperationalEvent("room.channel_error", { channel: "room", status });
          }
        });
    });

    return () => {
      active = false;
      if (channel) {
        releaseRealtimeChannel(client, channel);
      }
    };
  }, [queryClient, roomId]);
}
