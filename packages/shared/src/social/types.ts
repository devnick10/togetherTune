export const FRIENDSHIP_STATUSES = ["pending", "accepted", "rejected", "cancelled"] as const;
export type FriendshipStatus = (typeof FRIENDSHIP_STATUSES)[number];

export const NOTIFICATION_TYPES = ["friend_request", "friend_accepted", "friend_rejected"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const MAX_HISTORY_LIMIT = 100;
