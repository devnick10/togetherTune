import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { acquireRealtimeChannel, releaseRealtimeChannel } from "../../lib/realtimeChannel";
import { getSupabaseClient } from "../../lib/supabase";
import { listFriendships } from "./api";
import { socialKeys } from "./keys";

/**
 * Load the current user's friendships and refresh whenever any of their
 * friendship rows change. The subscription uses a private, per-user topic and
 * the friendships RLS policy, so it only ever receives the caller's own rows.
 */
export function useFriendships(currentUserId: string) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: socialKeys.friends(),
    queryFn: listFriendships,
  });

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client || !currentUserId) {
      return;
    }

    let active = true;
    let channel: Awaited<ReturnType<typeof acquireRealtimeChannel>> = null;

    void acquireRealtimeChannel(
      client,
      `social:user:${currentUserId}`,
      { config: { private: true } },
      () => active,
    ).then((acquired) => {
      if (!acquired) {
        return;
      }
      channel = acquired;
      acquired
        .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => {
          void queryClient.invalidateQueries({ queryKey: socialKeys.friends() });
        })
        .subscribe();
    });

    return () => {
      active = false;
      if (channel) {
        releaseRealtimeChannel(client, channel);
      }
    };
  }, [queryClient, currentUserId]);

  return {
    friendships: query.data ?? [],
    isPending: query.isPending,
    isError: query.isError,
  };
}
