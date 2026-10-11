const QUEUE_ERROR_MESSAGES: ReadonlyArray<{ match: string; message: string }> = [
  {
    match: "queue revision conflict",
    message: "The queue changed. Refreshing…",
  },
  { match: "queue full", message: "The queue is full." },
  { match: "invalid order", message: "That reorder was rejected." },
  { match: "unknown entry", message: "That track is no longer in the queue." },
  { match: "room not active", message: "This room is no longer active." },
  { match: "not a member", message: "You are no longer a member of this room." },
  { match: "invalid track", message: "That track is not available." },
  { match: "failed to fetch", message: "Network error. Check your connection and try again." },
];

export const GENERIC_QUEUE_ERROR = "The queue could not be updated. Try again.";

export function getQueueErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const normalized = raw.toLowerCase().replaceAll("_", " ");
  if (!normalized) {
    return GENERIC_QUEUE_ERROR;
  }
  const match = QUEUE_ERROR_MESSAGES.find((entry) => normalized.includes(entry.match));
  return match ? match.message : GENERIC_QUEUE_ERROR;
}
