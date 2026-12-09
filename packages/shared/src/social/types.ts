export const FRIENDSHIP_STATUSES = ["pending", "accepted", "rejected", "cancelled"] as const;
export type FriendshipStatus = (typeof FRIENDSHIP_STATUSES)[number];

export const NOTIFICATION_TYPES = ["friend_request", "friend_accepted", "friend_rejected"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const MAX_HISTORY_LIMIT = 100;

export const SONG_REACTIONS = ["like", "dislike", "replay"] as const;
export type SongReaction = (typeof SONG_REACTIONS)[number];

export const ROOM_ACTIVITY_TYPES = [
  "queue_updated",
  "playback_started",
  "playback_paused",
  "playback_resumed",
  "playback_stopped",
] as const;
export type RoomActivityType = (typeof ROOM_ACTIVITY_TYPES)[number];
