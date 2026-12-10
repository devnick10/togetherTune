import { ROOM_ACTIVITY_TYPES, SONG_REACTIONS } from "@togethertune/shared";
import type { RoomActivityType, SongReaction } from "@togethertune/shared";

import type {
  RoomFeedItem,
  RoomFeedKind,
  RoomReactableTrack,
  RoomSongReactionSummary,
} from "./types";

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

function isKnownActivityType(value: unknown): value is RoomActivityType {
  return typeof value === "string" && (ROOM_ACTIVITY_TYPES as readonly string[]).includes(value);
}

function isKnownReaction(value: unknown): value is SongReaction {
  return typeof value === "string" && (SONG_REACTIONS as readonly string[]).includes(value);
}

function parseFeedKind(value: unknown): RoomFeedKind {
  if (value !== "message" && value !== "activity") {
    throw new Error("malformed feed kind");
  }
  return value;
}

export function parseRoomFeedItem(raw: unknown): RoomFeedItem {
  if (!isRecord(raw)) {
    throw new Error("malformed room feed item");
  }
  const kind = parseFeedKind(raw.kind);
  const activityType = raw.activity_type == null ? null : raw.activity_type;
  if (kind === "activity" && !isKnownActivityType(activityType)) {
    throw new Error("malformed activity type");
  }
  if (kind === "message" && activityType !== null) {
    throw new Error("message cannot have an activity type");
  }

  return {
    id: requiredString(raw.id, "feed id"),
    kind,
    actorId: optionalString(raw.actor_id),
    actorUsername: optionalString(raw.actor_username),
    actorDisplayName: optionalString(raw.actor_display_name),
    body: kind === "message" ? requiredString(raw.body, "message body") : null,
    activityType: kind === "activity" ? (activityType as RoomActivityType) : null,
    trackId: optionalString(raw.track_id),
    trackTitle: optionalString(raw.track_title),
    createdAt: parseIsoTime(raw.created_at, "created_at"),
  };
}

export function parseRoomFeed(raw: unknown): RoomFeedItem[] {
  if (!Array.isArray(raw)) {
    throw new Error("malformed room feed payload");
  }
  return raw.map((entry) => parseRoomFeedItem(entry));
}

export function parseRoomReactableTracks(raw: unknown): RoomReactableTrack[] {
  if (!Array.isArray(raw)) {
    throw new Error("malformed reactable tracks payload");
  }
  return raw.map((entry) => {
    if (!isRecord(entry)) {
      throw new Error("malformed reactable track");
    }
    if (!Array.isArray(entry.sources) || !entry.sources.every((item) => typeof item === "string")) {
      throw new Error("malformed reactable sources");
    }
    return {
      trackId: requiredString(entry.track_id, "reactable track id"),
      title: optionalString(entry.title),
      artist: optionalString(entry.artist),
      sources: entry.sources,
    };
  });
}

export function parseRoomSongReactions(raw: unknown): RoomSongReactionSummary[] {
  if (!Array.isArray(raw)) {
    throw new Error("malformed reactions payload");
  }
  return raw.map((entry) => {
    if (!isRecord(entry)) {
      throw new Error("malformed reaction");
    }
    if (!isKnownReaction(entry.reaction)) {
      throw new Error("malformed reaction type");
    }
    if (
      typeof entry.reaction_count !== "number" ||
      !Number.isInteger(entry.reaction_count) ||
      entry.reaction_count < 0
    ) {
      throw new Error("malformed reaction count");
    }
    if (typeof entry.reacted !== "boolean") {
      throw new Error("malformed reaction viewer");
    }
    return {
      trackId: requiredString(entry.track_id, "reaction track id"),
      reaction: entry.reaction,
      count: entry.reaction_count,
      reacted: entry.reacted,
    };
  });
}

export function mergeRoomFeed(current: RoomFeedItem[], incoming: RoomFeedItem[]): RoomFeedItem[] {
  const byId = new Map<string, RoomFeedItem>();
  for (const item of current) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  return [...byId.values()].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  );
}

export function roomFeedActorName(item: RoomFeedItem): string {
  return item.actorDisplayName ?? item.actorUsername ?? "Someone";
}

export function activityDescription(item: RoomFeedItem, resolvedTitle?: string | null): string {
  const actor = roomFeedActorName(item);
  const track = item.trackTitle ?? resolvedTitle ?? "a track";
  switch (item.activityType) {
    case "queue_updated":
      return `${actor} updated the shared queue.`;
    case "playback_started":
      return `${actor} started playing ${track}.`;
    case "playback_paused":
      return `${actor} paused ${track}.`;
    case "playback_resumed":
      return `${actor} resumed ${track}.`;
    case "playback_stopped":
      return `${actor} stopped playback.`;
    default:
      return `${actor} updated the room.`;
  }
}
