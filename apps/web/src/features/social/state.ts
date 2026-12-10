import { FRIENDSHIP_STATUSES, NOTIFICATION_TYPES } from "@togethertune/shared";

import type { FriendshipStatus, NotificationType } from "@togethertune/shared";

import type { AppNotification, Friendship, RecentListeningEntry } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`malformed ${label}`);
  }
  return value;
}

function parseIsoTime(value: unknown, label: string): string {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new Error(`malformed ${label}`);
  }
  return value;
}

function isKnownStatus(value: unknown): value is FriendshipStatus {
  return typeof value === "string" && (FRIENDSHIP_STATUSES as readonly string[]).includes(value);
}

function isKnownType(value: unknown): value is NotificationType {
  return typeof value === "string" && (NOTIFICATION_TYPES as readonly string[]).includes(value);
}

export function parseFriendship(raw: unknown): Friendship {
  if (!isRecord(raw)) {
    throw new Error("malformed friendship");
  }
  if (!isKnownStatus(raw.status)) {
    throw new Error("malformed friendship status");
  }
  if (typeof raw.incoming !== "boolean") {
    throw new Error("malformed friendship direction");
  }

  return {
    id: requiredString(raw.id, "friendship id"),
    status: raw.status,
    requesterId: requiredString(raw.requester_id, "requester id"),
    addresseeId: requiredString(raw.addressee_id, "addressee id"),
    otherUserId: requiredString(raw.other_user_id, "other user id"),
    otherUsername: requiredString(raw.other_username, "other username"),
    otherDisplayName: requiredString(raw.other_display_name, "other display name"),
    incoming: raw.incoming,
    createdAt: parseIsoTime(raw.created_at, "created_at"),
    updatedAt: parseIsoTime(raw.updated_at, "updated_at"),
  };
}

export function parseFriendships(raw: unknown): Friendship[] {
  if (!Array.isArray(raw)) {
    throw new Error("malformed friendships payload");
  }
  return raw.map((entry) => parseFriendship(entry));
}

export function parseNotification(raw: unknown): AppNotification {
  if (!isRecord(raw)) {
    throw new Error("malformed notification");
  }
  if (!isKnownType(raw.type)) {
    throw new Error("malformed notification type");
  }

  const payload = isRecord(raw.payload) ? raw.payload : {};

  return {
    id: requiredString(raw.id, "notification id"),
    type: raw.type,
    actorId: optionalString(raw.actor_id),
    actorUsername: optionalString(raw.actor_username),
    actorDisplayName: optionalString(raw.actor_display_name),
    payload: {
      friendship_id: typeof payload.friendship_id === "string" ? payload.friendship_id : undefined,
      username: typeof payload.username === "string" ? payload.username : undefined,
      display_name: typeof payload.display_name === "string" ? payload.display_name : undefined,
    },
    readAt: raw.read_at == null ? null : parseIsoTime(raw.read_at, "read_at"),
    createdAt: parseIsoTime(raw.created_at, "created_at"),
  };
}

export function parseNotifications(raw: unknown): AppNotification[] {
  if (!Array.isArray(raw)) {
    throw new Error("malformed notifications payload");
  }
  return raw.map((entry) => parseNotification(entry));
}

export function parseRecentListening(raw: unknown): RecentListeningEntry[] {
  if (!Array.isArray(raw)) {
    throw new Error("malformed history payload");
  }
  return raw.map((entry) => {
    if (!isRecord(entry)) {
      throw new Error("malformed history entry");
    }
    if (
      entry.duration_ms !== null &&
      (typeof entry.duration_ms !== "number" || !Number.isFinite(entry.duration_ms))
    ) {
      throw new Error("malformed history duration");
    }
    return {
      id: requiredString(entry.id, "history id"),
      roomId: requiredString(entry.room_id, "history room"),
      trackId: requiredString(entry.track_id, "history track"),
      trackTitle: optionalString(entry.track_title),
      durationMs: entry.duration_ms as number | null,
      startedAt: parseIsoTime(entry.started_at, "started_at"),
      endedAt: entry.ended_at == null ? null : parseIsoTime(entry.ended_at, "ended_at"),
    };
  });
}

/** Label the actor of a notification for display. */
export function notificationActorName(notification: AppNotification): string {
  return (
    notification.actorDisplayName ??
    notification.actorUsername ??
    notification.payload.display_name ??
    notification.payload.username ??
    "Someone"
  );
}

export function notificationTitle(type: NotificationType): string {
  switch (type) {
    case "friend_request":
      return "Friend request";
    case "friend_accepted":
      return "Friends now";
    case "friend_rejected":
      return "Request declined";
  }
}

export function notificationDescription(notification: AppNotification): string {
  const actor = notificationActorName(notification);
  switch (notification.type) {
    case "friend_request":
      return `${actor} sent you a friend request.`;
    case "friend_accepted":
      return `${actor} accepted your friend request.`;
    case "friend_rejected":
      return `${actor} declined your friend request.`;
  }
}

/** Compact relative time label, e.g. "just now", "5m", "2h", "3d". */
export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const time = Date.parse(iso);
  const diff = Math.max(0, nowMs - time);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  if (days <= 30) {
    return `${days}d`;
  }
  const timestamp = new Date(time);
  return `${timestamp.getFullYear()}-${String(timestamp.getMonth() + 1).padStart(2, "0")}-${String(
    timestamp.getDate(),
  ).padStart(2, "0")}`;
}
