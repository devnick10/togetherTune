import { useEffect, useState } from "react";

import { getSupabaseClient } from "../../lib/supabase";
import { flattenPresenceState, type PresenceSession } from "./presenceState";

export function useRealtimePresence(roomId: string, currentUserId: string): PresenceSession[] {
  const client = getSupabaseClient();
  const [presence, setPresence] = useState<PresenceSession[]>([]);

  useEffect(() => {
    if (!client) {
      return;
    }

    const channel = client.channel(`presence:room:${roomId}`, {
      config: { private: true, presence: { key: currentUserId } },
    });
    let active = true;

    const refresh = () => {
      if (!active) {
        return;
      }
      setPresence(flattenPresenceState(channel.presenceState()));
    };

    channel
      .on("presence", { event: "sync" }, refresh)
      .on("presence", { event: "join" }, refresh)
      .on("presence", { event: "leave" }, refresh)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void channel.track({ userId: currentUserId, joinedAt: new Date().toISOString() });
        }
      });

    return () => {
      active = false;
      void (async () => {
        await channel.untrack();
        await client.removeChannel(channel);
      })();
    };
  }, [client, roomId, currentUserId]);

  return presence;
}
