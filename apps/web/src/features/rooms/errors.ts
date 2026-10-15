const ROOM_ERROR_MESSAGES: ReadonlyArray<{ match: string; message: string }> = [
  { match: "invalid room name", message: "Room name must be 1–60 characters." },
  { match: "room is full", message: "That room is full." },
  { match: "room full", message: "That room is full." },
  { match: "already member", message: "You are already in this room." },
  { match: "invite used", message: "That invite has already been used." },
  { match: "invite revoked", message: "That invite has been revoked." },
  { match: "invite expired", message: "That invite has expired." },
  { match: "invalid token", message: "That invite code is not valid." },
  { match: "room not active", message: "That room is no longer active." },
  { match: "not owner", message: "Only the room owner can do that." },
  { match: "not a member", message: "You are not a member of that room." },
  {
    match: "too many invites",
    message: "This room already has the maximum number of active invites.",
  },
  {
    match: "rate limited",
    message: "You're doing that too often. Please wait a few minutes and try again.",
  },
  { match: "not authenticated", message: "Please sign in to continue." },
  { match: "failed to fetch", message: "Network error. Check your connection and try again." },
  { match: "duplicate key", message: "You are already in this room." },
];

export const GENERIC_ROOM_ERROR = "Something went wrong. Please try again.";

export function getRoomErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const normalized = raw.toLowerCase().replaceAll("_", " ");

  if (!normalized) {
    return GENERIC_ROOM_ERROR;
  }

  const match = ROOM_ERROR_MESSAGES.find((entry) => normalized.includes(entry.match));
  return match ? match.message : GENERIC_ROOM_ERROR;
}
