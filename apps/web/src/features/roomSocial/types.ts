import type { RoomActivityType, SongReaction } from "@togethertune/shared";

export type RoomFeedKind = "message" | "activity";

export interface RoomFeedItem {
  id: string;
  kind: RoomFeedKind;
  actorId: string | null;
  actorUsername: string | null;
  actorDisplayName: string | null;
  body: string | null;
  activityType: RoomActivityType | null;
  trackId: string | null;
  trackTitle: string | null;
  createdAt: string;
}

export interface RoomReactableTrack {
  trackId: string;
  title: string | null;
  artist: string | null;
  sources: string[];
}

export interface RoomSongReactionSummary {
  trackId: string;
  reaction: SongReaction;
  count: number;
  reacted: boolean;
}
