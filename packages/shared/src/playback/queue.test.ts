import { describe, expect, it } from "vitest";

import {
  MAX_QUEUE_ENTRIES,
  moveQueueEntry,
  moveQueueEntryTo,
  nextQueueEntry,
  orderedEntryIds,
  sortQueueEntries,
} from "./queue";
import type { QueueEntry } from "./queue";

const entry = (overrides: Partial<QueueEntry>): QueueEntry => ({
  id: "entry-1",
  position: 1,
  trackId: "sample-tone-440",
  addedBy: null,
  addedByName: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("sortQueueEntries", () => {
  it("sorts by position", () => {
    const entries = [entry({ id: "b", position: 2 }), entry({ id: "a", position: 1 })];
    expect(sortQueueEntries(entries).map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("breaks position ties by created_at, then id, without mutating input", () => {
    const entries = [
      entry({ id: "z", position: 1, createdAt: "2026-01-02T00:00:00.000Z" }),
      entry({ id: "a", position: 1, createdAt: "2026-01-01T00:00:00.000Z" }),
    ];
    expect(sortQueueEntries(entries).map((e) => e.id)).toEqual(["a", "z"]);
    expect(entries.map((e) => e.id)).toEqual(["z", "a"]);
  });
});

describe("orderedEntryIds", () => {
  it("returns ids in queue order", () => {
    const entries = [entry({ id: "b", position: 2 }), entry({ id: "a", position: 1 })];
    expect(orderedEntryIds(entries)).toEqual(["a", "b"]);
  });
});

describe("nextQueueEntry", () => {
  it("returns null for an empty queue", () => {
    expect(nextQueueEntry([], "sample-tone-440")).toBeNull();
  });

  it("returns the first entry when nothing is playing", () => {
    const entries = [entry({ id: "a", position: 1 }), entry({ id: "b", position: 2 })];
    expect(nextQueueEntry(entries, null)?.id).toBe("a");
  });

  it("returns the entry after the playing track", () => {
    const entries = [
      entry({ id: "a", position: 1, trackId: "sample-tone-220" }),
      entry({ id: "b", position: 2, trackId: "sample-tone-440" }),
      entry({ id: "c", position: 3, trackId: "sample-tone-660" }),
    ];
    expect(nextQueueEntry(entries, "sample-tone-440")?.id).toBe("c");
  });

  it("returns the first entry after the last one (wraps around)", () => {
    const entries = [
      entry({ id: "a", position: 1, trackId: "sample-tone-220" }),
      entry({ id: "b", position: 2, trackId: "sample-tone-440" }),
    ];
    expect(nextQueueEntry(entries, "sample-tone-440")?.id).toBe("a");
  });

  it("returns the first entry when the playing track is not in the queue", () => {
    const entries = [entry({ id: "a", position: 1, trackId: "sample-tone-220" })];
    expect(nextQueueEntry(entries, "sample-tone-660")?.id).toBe("a");
  });
});

describe("moveQueueEntry", () => {
  const entries = [
    entry({ id: "a", position: 1 }),
    entry({ id: "b", position: 2 }),
    entry({ id: "c", position: 3 }),
  ];

  it("moves an entry up", () => {
    expect(moveQueueEntry(entries, "b", -1)?.map((e) => e.id)).toEqual(["b", "a", "c"]);
  });

  it("moves an entry down", () => {
    expect(moveQueueEntry(entries, "a", 1)?.map((e) => e.id)).toEqual(["b", "a", "c"]);
  });

  it("clamps at the boundary", () => {
    expect(moveQueueEntry(entries, "a", -1)).toBeNull();
    expect(moveQueueEntry(entries, "c", 1)).toBeNull();
  });

  it("returns null for an unknown id", () => {
    expect(moveQueueEntry(entries, "nope", 1)).toBeNull();
  });
});

describe("moveQueueEntryTo", () => {
  const entries = [
    entry({ id: "a", position: 1 }),
    entry({ id: "b", position: 2 }),
    entry({ id: "c", position: 3 }),
  ];

  it("moves an entry to the target's position", () => {
    expect(moveQueueEntryTo(entries, "a", "c")?.map((e) => e.id)).toEqual(["b", "c", "a"]);
    expect(moveQueueEntryTo(entries, "c", "a")?.map((e) => e.id)).toEqual(["c", "a", "b"]);
  });

  it("returns null when the source and target are the same", () => {
    expect(moveQueueEntryTo(entries, "b", "b")).toBeNull();
  });

  it("returns null for an unknown source or target", () => {
    expect(moveQueueEntryTo(entries, "nope", "a")).toBeNull();
    expect(moveQueueEntryTo(entries, "a", "nope")).toBeNull();
  });
});

describe("MAX_QUEUE_ENTRIES", () => {
  it("is exported for the client to mirror the server cap", () => {
    expect(MAX_QUEUE_ENTRIES).toBe(50);
  });
});
