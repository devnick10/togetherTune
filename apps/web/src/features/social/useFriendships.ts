import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { getSupabaseClient } from "../../lib/supabase";
import { listFriendships } from "./api";
import { socialKeys } from "./keys";

/**
 * Load the current user's friendships and refresh whenever any of their
 * friendship rows change. The realtime subscription relies on the friendships
 * RLS policy, so it only ever receives rows the caller participates in.
 */
export function useFriendships() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: socialKeys.friends(),
    queryFn: listFriendships,
  });

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    const channel = client
      .channel("social:friendships")
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => {
        void queryClient.invalidateQueries({ queryKey: socialKeys.friends() });
      })
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [queryClient]);

  return {
    friendships: query.data ?? [],
    isPending: query.isPending,
    isError: query.isError,
  };
}
