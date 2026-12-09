const ROOM_SOCIAL_ERROR_MESSAGES: ReadonlyArray<{ match: string; message: string }> = [
  { match: "invalid message", message: "Write a message between 1 and 500 characters." },
  { match: "invalid reaction", message: "That reaction is not supported." },
  {
    match: "track not reactable",
    message: "That track is no longer playing, queued, or in a playlist.",
  },
  { match: "invalid track", message: "That track is not available." },
  {
    match: "rate limited",
    message: "You're doing that too often. Please wait and try again.",
  },
  { match: "room not active", message: "This room is no longer active." },
  { match: "not a member", message: "You are no longer a member of this room." },
  { match: "failed to fetch", message: "Network error. Check your connection and try again." },
];

export const GENERIC_ROOM_SOCIAL_ERROR = "The room chat could not be updated. Try again.";

export function getRoomSocialErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const normalized = raw.toLowerCase().replaceAll("_", " ");
  if (!normalized) {
    return GENERIC_ROOM_SOCIAL_ERROR;
  }
  const match = ROOM_SOCIAL_ERROR_MESSAGES.find((entry) => normalized.includes(entry.match));
  return match ? match.message : GENERIC_ROOM_SOCIAL_ERROR;
}
