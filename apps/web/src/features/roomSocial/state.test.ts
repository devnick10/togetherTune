import { describe, expect, it } from "vitest";

import {
  activityDescription,
  mergeRoomFeed,
  parseRoomFeed,
  parseRoomFeedItem,
  parseRoomReactableTracks,
  parseRoomSongReactions,
  roomFeedActorName,
} from "./state";

const message = {
  id: "11111111-1111-1111-1111-111111111111",
  kind: "message",
  actor_id: "22222222-2222-2222-2222-222222222222",
  actor_username: "alice",
  actor_display_name: "Alice",
  body: "Hello room",
  activity_type: null,
  track_id: null,
  track_title: null,
  created_at: "2026-12-08T10:00:00.000Z",
};

const activity = {
  id: "33333333-3333-3333-3333-333333333333",
  kind: "activity",
  actor_id: "22222222-2222-2222-2222-222222222222",
  actor_username: "alice",
  actor_display_name: "Alice",
  body: null,
  activity_type: "playback_started",
  track_id: "sample-tone-440",
  track_title: "Middle tone (440 Hz)",
  created_at: "2026-12-08T10:01:00.000Z",
};

const reactableTrack = {
  track_id: "sample-tone-440",
  title: "Middle tone (440 Hz)",
  artist: null,
  sources: ["Now playing", "Queue"],
};

const reaction = {
  track_id: "sample-tone-440",
  reaction: "like",
  reaction_count: 2,
  reacted: true,
};

describe("room social parsers", () => {
  it("parses messages and activity items", () => {
    expect(parseRoomFeed([message, activity])).toHaveLength(2);
    expect(parseRoomFeedItem(activity).activityType).toBe("playback_started");
    expect(parseRoomFeedItem(message).body).toBe("Hello room");
  });

  it("rejects malformed feed items", () => {
    expect(() => parseRoomFeed({})).toThrow();
    expect(() => parseRoomFeedItem({ ...message, body: "" })).toThrow();
    expect(() => parseRoomFeedItem({ ...activity, activity_type: "unknown" })).toThrow();
    expect(() => parseRoomFeedItem({ ...message, created_at: "not-a-date" })).toThrow();
  });

  it("parses reactable tracks and reaction summaries", () => {
    expect(parseRoomReactableTracks([reactableTrack])[0]?.sources).toEqual([
      "Now playing",
      "Queue",
    ]);
    expect(parseRoomSongReactions([reaction])[0]).toEqual({
      trackId: "sample-tone-440",
      reaction: "like",
      count: 2,
      reacted: true,
    });
  });

  it("rejects malformed reaction and track payloads", () => {
    expect(() => parseRoomReactableTracks([{ ...reactableTrack, sources: [1] }])).toThrow();
    expect(() => parseRoomSongReactions([{ ...reaction, reaction: "love" }])).toThrow();
    expect(() => parseRoomSongReactions([{ ...reaction, reaction_count: -1 }])).toThrow();
    expect(() => parseRoomSongReactions([{ ...reaction, reacted: "yes" }])).toThrow();
  });
});

describe("room feed helpers", () => {
  it("merges pages newest-first without duplicates", () => {
    const older = {
      ...message,
      id: "44444444-4444-4444-4444-444444444444",
      created_at: "2026-12-08T09:59:00.000Z",
    };
    const merged = mergeRoomFeed(
      parseRoomFeed([activity, message]),
      parseRoomFeed([message, older]),
    );

    expect(merged.map((item) => item.id)).toEqual([activity.id, message.id, older.id]);
  });

  it("describes each activity type", () => {
    expect(activityDescription(parseRoomFeedItem(activity))).toBe(
      "Alice started playing Middle tone (440 Hz).",
    );
    expect(
      activityDescription(
        parseRoomFeedItem({
          ...activity,
          activity_type: "queue_updated",
          track_id: null,
          track_title: null,
        }),
      ),
    ).toBe("Alice updated the shared queue.");
    expect(roomFeedActorName(parseRoomFeedItem(message))).toBe("Alice");
  });

  it("falls back when an actor profile is missing", () => {
    const parsed = parseRoomFeedItem({
      ...message,
      actor_id: null,
      actor_username: null,
      actor_display_name: null,
    });
    expect(roomFeedActorName(parsed)).toBe("Someone");
  });
});
