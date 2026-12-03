import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

type ChannelOptions = Parameters<SupabaseClient["channel"]>[1];

/**
 * Supabase keys channels by topic and `removeChannel` is async, so a fast
 * unmount/remount (notably React StrictMode's development double-invoke) can
 * hand back the previous, already-subscribed channel and throw when new
 * callbacks are attached. Serialize removal per topic before acquiring again.
 */
const pendingRemovals = new Map<string, Promise<void>>();

export async function acquireRealtimeChannel(
  client: SupabaseClient,
  topic: string,
  options: ChannelOptions,
  isActive: () => boolean,
): Promise<RealtimeChannel | null> {
  // Yield first so an effect that is torn down immediately (React StrictMode's
  // development double-invoke) can mark itself inactive before we allocate.
  await Promise.resolve();

  const previous = pendingRemovals.get(topic);
  if (previous) {
    await previous;
  }
  if (!isActive()) {
    return null;
  }
  return client.channel(topic, options);
}

export function releaseRealtimeChannel(client: SupabaseClient, channel: RealtimeChannel): void {
  const { topic } = channel;
  const removal = client.removeChannel(channel).then(
    () => undefined,
    () => undefined,
  );
  pendingRemovals.set(topic, removal);
  void removal.finally(() => {
    if (pendingRemovals.get(topic) === removal) {
      pendingRemovals.delete(topic);
    }
  });
}
