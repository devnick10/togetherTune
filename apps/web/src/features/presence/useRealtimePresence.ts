import { useEffect, useState } from "react";

import { acquireRealtimeChannel, releaseRealtimeChannel } from "../../lib/realtimeChannel";
import { getSupabaseClient } from "../../lib/supabase";
import { flattenPresenceState, type PresenceSession } from "./presenceState";

export function useRealtimePresence(roomId: string, currentUserId: string): PresenceSession[] {
  const client = getSupabaseClient();
  const [presence, setPresence] = useState<PresenceSession[]>([]);

  useEffect(() => {
    if (!client) {
      return;
    }

    let active = true;
    let channel: Awaited<ReturnType<typeof acquireRealtimeChannel>> = null;

    void acquireRealtimeChannel(
      client,
      `presence:room:${roomId}`,
      { config: { private: true, presence: { key: currentUserId } } },
      () => active,
    ).then((acquired) => {
      if (!acquired) {
        return;
      }
      channel = acquired;

      const refresh = () => {
        if (!active) {
          return;
        }
        setPresence(flattenPresenceState(acquired.presenceState()));
      };

      acquired
        .on("presence", { event: "sync" }, refresh)
        .on("presence", { event: "join" }, refresh)
        .on("presence", { event: "leave" }, refresh)
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            void acquired.track({ userId: currentUserId, joinedAt: new Date().toISOString() });
          }
        });
    });

    return () => {
      active = false;
      if (channel) {
        releaseRealtimeChannel(client, channel);
      }
    };
  }, [client, roomId, currentUserId]);

  return presence;
}
