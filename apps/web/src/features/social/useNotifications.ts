import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { getSupabaseClient } from "../../lib/supabase";
import { listNotifications } from "./api";
import { socialKeys } from "./keys";

/**
 * Load the current user's notifications and refresh when new rows arrive. The
 * subscription uses a private, per-user topic plus the notifications RLS policy,
 * keeping the realtime channel recipient-only.
 */
export function useNotifications(currentUserId: string) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: socialKeys.notifications(),
    queryFn: listNotifications,
  });

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client || !currentUserId) {
      return;
    }

    const channel = client
      .channel(`social:user:${currentUserId}`, { config: { private: true } })
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => {
        void queryClient.invalidateQueries({ queryKey: socialKeys.notifications() });
      })
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [queryClient, currentUserId]);

  const notifications = query.data ?? [];

  return {
    notifications,
    unreadCount: notifications.filter((notification) => notification.readAt === null).length,
    isPending: query.isPending,
    isError: query.isError,
  };
}
