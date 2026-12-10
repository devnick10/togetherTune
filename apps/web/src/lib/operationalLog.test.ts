import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildOperationalLogEntry,
  classifyOperationalError,
  errorCodeOf,
  errorNameOf,
  logOperationalEvent,
} from "./operationalLog";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("operational logging", () => {
  it("keeps allowlisted fields and drops arbitrary values", () => {
    const entry = buildOperationalLogEntry(
      "playback.provider_error",
      {
        channel: "playback",
        provider: "audius",
        reason: "provider_error",
        errorName: "AudiusApiError",
        errorCode: "429",
        driftMs: 2_400,
        thresholdMs: 2_000,
        roomId: "secret-room-id",
        email: "person@example.com",
        message: "raw provider text",
        trackTitle: "Private song title",
      } as never,
      new Date("2026-12-10T12:00:00.000Z"),
    );

    expect(entry).toEqual({
      event: "playback.provider_error",
      timestamp: "2026-12-10T12:00:00.000Z",
      channel: "playback",
      provider: "audius",
      reason: "provider_error",
      errorName: "AudiusApiError",
      errorCode: "429",
      driftMs: 2_400,
      thresholdMs: 2_000,
    });
  });

  it("normalizes whitespace, truncates strings, and ignores invalid numbers", () => {
    const entry = buildOperationalLogEntry("queue.mutation_failed", {
      operation: `  reorder\n${"x".repeat(200)}  `,
      revision: Number.NaN,
      channel: "queue",
    });

    expect(entry.operation).toHaveLength(120);
    expect(entry.operation).not.toContain("\n");
    expect(entry).not.toHaveProperty("revision");
    expect(entry.channel).toBe("queue");
  });

  it("writes a single structured warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    logOperationalEvent("chat.send_failed", {
      channel: "chat",
      operation: "send",
      reason: "network",
      errorName: "TypeError",
    });

    expect(warn).toHaveBeenCalledWith(
      "[togethertune] chat.send_failed",
      expect.objectContaining({
        event: "chat.send_failed",
        channel: "chat",
        operation: "send",
        reason: "network",
        errorName: "TypeError",
      }),
    );
  });

  it("classifies failures without retaining raw messages", () => {
    expect(classifyOperationalError(new Error("queue revision conflict"))).toBe(
      "revision_conflict",
    );
    expect(classifyOperationalError(new Error("rate_limited"))).toBe("rate_limited");
    expect(classifyOperationalError("Failed to fetch")).toBe("network");
    expect(classifyOperationalError("Audius request failed (503).")).toBe("provider_error");
    expect(classifyOperationalError("something private")).toBe("unknown");
  });

  it("extracts only safe error names and codes", () => {
    const error = Object.assign(new Error("private details"), {
      name: "PostgrestError",
      code: "PGRST301",
    });

    expect(errorNameOf(error)).toBe("PostgrestError");
    expect(errorCodeOf(error)).toBe("PGRST301");
    expect(errorCodeOf({ code: "contains spaces or/pii" })).toBeUndefined();
    expect(errorNameOf("not an error")).toBe("UnknownError");
  });
});
