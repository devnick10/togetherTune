import { describe, expect, it } from "vitest";

import { GENERIC_SOCIAL_ERROR, getSocialErrorMessage } from "./errors";

describe("getSocialErrorMessage", () => {
  it("maps database exception codes to friendly text", () => {
    expect(getSocialErrorMessage(new Error("cannot_friend_self"))).toBe(
      "You can't send a friend request to yourself.",
    );
    expect(getSocialErrorMessage(new Error("duplicate_request"))).toContain("already exists");
    expect(getSocialErrorMessage(new Error("already_friends"))).toContain("already friends");
    expect(getSocialErrorMessage("not_a_participant")).toBe(
      "You can't change someone else's friendship.",
    );
    expect(getSocialErrorMessage(new Error("invalid_state"))).toBe(
      "That friend request is no longer pending.",
    );
  });

  it("maps network failures", () => {
    expect(getSocialErrorMessage(new Error("TypeError: Failed to fetch"))).toBe(
      "Network error. Check your connection and try again.",
    );
  });

  it("falls back to a generic message", () => {
    expect(getSocialErrorMessage(new Error("boom"))).toBe(
      "Something went wrong. Please try again.",
    );
    expect(getSocialErrorMessage(undefined)).toBe("Something went wrong. Please try again.");
  });
});
