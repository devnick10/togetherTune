const PLAYLIST_ERROR_MESSAGES: ReadonlyArray<{ match: string; message: string }> = [
  {
    match: "playlist revision conflict",
    message: "The playlists changed. Refreshing…",
  },
  { match: "duplicate playlist name", message: "A playlist with that name already exists." },
  { match: "playlist limit reached", message: "This room has reached its playlist limit." },
  {
    match: "playlist track limit reached",
    message: "This playlist is full (100 tracks).",
  },
  { match: "playlist not found", message: "That playlist no longer exists." },
  {
    match: "playlist track not found",
    message: "That track is no longer in the playlist.",
  },
  { match: "invalid playlist name", message: "Enter a valid playlist name." },
  { match: "invalid order", message: "That reorder was rejected." },
  { match: "room not active", message: "This room is no longer active." },
  { match: "not a member", message: "You are no longer a member of this room." },
  { match: "invalid track", message: "That track is not available." },
  { match: "rate limited", message: "You're doing that too often. Please wait and try again." },
  { match: "failed to fetch", message: "Network error. Check your connection and try again." },
];

export const GENERIC_PLAYLIST_ERROR = "The playlists could not be updated. Try again.";

export function getPlaylistErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const normalized = raw.toLowerCase().replaceAll("_", " ");
  if (!normalized) {
    return GENERIC_PLAYLIST_ERROR;
  }
  const match = PLAYLIST_ERROR_MESSAGES.find((entry) => normalized.includes(entry.match));
  return match ? match.message : GENERIC_PLAYLIST_ERROR;
}
