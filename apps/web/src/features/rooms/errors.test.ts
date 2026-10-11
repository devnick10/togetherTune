import { describe, expect, it } from "vitest";

import { GENERIC_ROOM_ERROR, getRoomErrorMessage } from "./errors";

describe("getRoomErrorMessage", () => {
  it("maps database exception messages to friendly text", () => {
    expect(getRoomErrorMessage("invalid_token")).toBe("That invite code is not valid.");
    expect(getRoomErrorMessage("invite_expired")).toBe("That invite has expired.");
    expect(getRoomErrorMessage("invite_used")).toBe("That invite has already been used.");
    expect(getRoomErrorMessage("invite_revoked")).toBe("That invite has been revoked.");
    expect(getRoomErrorMessage("already_member")).toBe("You are already in this room.");
    expect(getRoomErrorMessage("Room is full (max 2 members).")).toBe("That room is full.");
    expect(getRoomErrorMessage("invalid_room_name")).toBe("Room name must be 1–60 characters.");
  });

  it("falls back to a generic message for unknown errors", () => {
    expect(getRoomErrorMessage("some unexpected error")).toBe(GENERIC_ROOM_ERROR);
    expect(getRoomErrorMessage(undefined)).toBe(GENERIC_ROOM_ERROR);
    expect(getRoomErrorMessage(new Error("boom"))).toBe(GENERIC_ROOM_ERROR);
  });

  it("is case insensitive", () => {
    expect(getRoomErrorMessage("INVALID TOKEN")).toBe("That invite code is not valid.");
  });
});
