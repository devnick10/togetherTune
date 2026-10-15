import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState } from "../components/ui/ErrorState";
import { LoadingState } from "../components/ui/LoadingState";
import { useAuth } from "../features/auth/useAuth";
import { markAllNotificationsRead, markNotificationsRead } from "../features/social/api";
import { getSocialErrorMessage } from "../features/social/errors";
import { socialKeys } from "../features/social/keys";
import {
  formatRelativeTime,
  notificationDescription,
  notificationTitle,
} from "../features/social/state";
import { useNotifications } from "../features/social/useNotifications";

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { notifications, unreadCount, isPending, isError } = useNotifications(user?.id ?? "");
  const [actionError, setActionError] = useState<string | null>(null);

  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: socialKeys.notifications() });

  const markRead = useMutation({
    mutationFn: markNotificationsRead,
    onSuccess: invalidate,
    onError: (error) => setActionError(getSocialErrorMessage(error)),
  });

  const markAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: invalidate,
    onError: (error) => setActionError(getSocialErrorMessage(error)),
  });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold text-zinc-50">Notifications</h1>
          <p className="text-sm text-zinc-400">
            {unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up."}
          </p>
        </div>
        {unreadCount > 0 ? (
          <Button
            onClick={() => {
              setActionError(null);
              markAll.mutate();
            }}
            isLoading={markAll.isPending}
          >
            Mark all read
          </Button>
        ) : null}
      </header>

      {actionError ? (
        <p
          role="alert"
          className="rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
        >
          {actionError}
        </p>
      ) : null}

      {isPending ? <LoadingState label="Loading your notifications" /> : null}

      {isError ? (
        <ErrorState
          title="Could not load your notifications"
          description="Please try again in a moment."
        />
      ) : null}

      {!isPending && !isError && notifications.length === 0 ? (
        <EmptyState
          title="No notifications"
          description="Friend requests and responses will appear here."
        />
      ) : null}

      {!isPending && !isError && notifications.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {notifications.map((notification) => {
            const unread = notification.readAt === null;
            return (
              <li
                key={notification.id}
                className={
                  unread
                    ? "flex items-start justify-between gap-3 rounded-md border border-violet-800/60 bg-violet-950/20 px-3 py-3"
                    : "flex items-start justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-3"
                }
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-medium text-zinc-100">
                      {notificationTitle(notification.type)}
                    </span>
                    {unread ? (
                      <span className="rounded-full bg-violet-500/20 px-2 py-0.5 text-xs font-medium text-violet-300">
                        New
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-sm text-zinc-400">
                    {notificationDescription(notification)}
                  </span>
                  <span className="mt-1 block text-xs text-zinc-500">
                    {formatRelativeTime(notification.createdAt)}
                  </span>
                </span>
                {unread ? (
                  <Button
                    className="shrink-0 px-3 py-1.5 text-xs"
                    isLoading={markRead.isPending}
                    onClick={() => {
                      setActionError(null);
                      markRead.mutate([notification.id]);
                    }}
                  >
                    Mark read
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
