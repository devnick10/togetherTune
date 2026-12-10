import type { FriendshipStatus, NotificationType } from "@togethertune/shared";

export interface Friendship {
  id: string;
  status: FriendshipStatus;
  requesterId: string;
  addresseeId: string;
  otherUserId: string;
  otherUsername: string;
  otherDisplayName: string;
  /** True when the other participant requested the current user. */
  incoming: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  actorId: string | null;
  actorUsername: string | null;
  actorDisplayName: string | null;
  payload: { friendship_id?: string; username?: string; display_name?: string };
  readAt: string | null;
  createdAt: string;
}

export interface RecentListeningEntry {
  id: string;
  roomId: string;
  trackId: string;
  trackTitle: string | null;
  durationMs: number | null;
  startedAt: string;
  endedAt: string | null;
}

export interface ProfileSearchResult {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}
