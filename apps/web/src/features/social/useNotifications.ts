import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { getSupabaseClient } from "../../lib/supabase";
import { listNotifications } from "./api";
import { socialKeys } from "./keys";

/**
 * Load the current user's notifications and refresh when new rows arrive. The
 * notifications RLS policy keeps the realtime channel recipient-only.
 */
export function useNotifications() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: socialKeys.notifications(),
    queryFn: listNotifications,
  });

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    const channel = client
      .channel("social:notifications")
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => {
        void queryClient.invalidateQueries({ queryKey: socialKeys.notifications() });
      })
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [queryClient]);

  const notifications = query.data ?? [];

  return {
    notifications,
    unreadCount: notifications.filter((notification) => notification.readAt === null).length,
    isPending: query.isPending,
    isError: query.isError,
  };
}
