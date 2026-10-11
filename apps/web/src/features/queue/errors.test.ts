import { describe, expect, it } from "vitest";

import { GENERIC_QUEUE_ERROR, getQueueErrorMessage } from "./errors";

describe("getQueueErrorMessage", () => {
  it("maps queue revision conflicts to a refresh hint", () => {
    expect(getQueueErrorMessage("queue_revision_conflict")).toContain("Refreshing");
  });

  it("maps underscore messages (PostgREST style) too", () => {
    expect(getQueueErrorMessage("queue_full")).toContain("full");
    expect(getQueueErrorMessage("invalid_order")).toContain("reorder");
    expect(getQueueErrorMessage("unknown_entry")).toContain("no longer in the queue");
    expect(getQueueErrorMessage("invalid_track")).toContain("not available");
    expect(getQueueErrorMessage("not_a_member")).toContain("no longer a member");
    expect(getQueueErrorMessage("not_authenticated")).toBe(GENERIC_QUEUE_ERROR);
  });

  it("handles Error instances", () => {
    expect(getQueueErrorMessage(new Error("queue revision conflict"))).toContain("Refreshing");
  });

  it("falls back for unknown errors", () => {
    expect(getQueueErrorMessage(new Error("boom"))).toBe(GENERIC_QUEUE_ERROR);
    expect(getQueueErrorMessage(undefined)).toBe(GENERIC_QUEUE_ERROR);
    expect(getQueueErrorMessage("")).toBe(GENERIC_QUEUE_ERROR);
  });
});
