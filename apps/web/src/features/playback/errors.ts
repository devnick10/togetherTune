const PLAYBACK_ERROR_MESSAGES: ReadonlyArray<{ match: string; message: string }> = [
  {
    match: "revision conflict",
    message: "Playback changed in another window. Resyncing…",
  },
  { match: "room not active", message: "This room is no longer active." },
  { match: "not a member", message: "You are no longer a member of this room." },
  { match: "invalid track", message: "That track is not available." },
  { match: "unsupported provider", message: "That track's provider is not available." },
  { match: "invalid status", message: "That playback action is not allowed." },
  { match: "invalid position", message: "That position is out of range." },
  { match: "failed to fetch", message: "Network error. Check your connection and try again." },
  {
    match: "audius track unavailable",
    message: "This Audius track is unavailable.",
  },
  {
    match: "audius track gated",
    message: "This Audius track is gated or unavailable in your region.",
  },
  {
    match: "audius rate limit",
    message: "Audius is rate-limiting requests. Try again shortly.",
  },
  {
    match: "autoplay blocked",
    message: "Your browser blocked playback. Press play again.",
  },
  {
    match: "audius",
    message: "Audius could not play that track. It may be unavailable or region-restricted.",
  },
];

export const GENERIC_PLAYBACK_ERROR = "Playback could not be updated. Try again.";

export function getPlaybackErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const normalized = raw.toLowerCase().replaceAll("_", " ");
  if (!normalized) {
    return GENERIC_PLAYBACK_ERROR;
  }
  const match = PLAYBACK_ERROR_MESSAGES.find((entry) => normalized.includes(entry.match));
  return match ? match.message : GENERIC_PLAYBACK_ERROR;
}
