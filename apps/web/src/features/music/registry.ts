import type { MusicTrack } from "@togethertune/shared";

import { sampleMusicProvider } from "./sampleProvider";
import type { MusicProvider } from "./types";

const PROVIDERS: readonly MusicProvider[] = [sampleMusicProvider];
const PROVIDERS_BY_ID = new Map(PROVIDERS.map((provider) => [provider.id, provider] as const));

export function listMusicProviders(): readonly MusicProvider[] {
  return PROVIDERS;
}

export function getMusicProvider(providerId: string): MusicProvider | null {
  return PROVIDERS_BY_ID.get(providerId) ?? null;
}

export function getDefaultMusicProvider(): MusicProvider {
  return PROVIDERS[0]!;
}

/** Resolve a catalog key across all registered providers. */
export function resolveMusicTrack(catalogKey: string | null | undefined): MusicTrack | null {
  if (!catalogKey) {
    return null;
  }
  for (const provider of PROVIDERS) {
    const track = provider.resolveTrack(catalogKey);
    if (track) {
      return track;
    }
  }
  return null;
}

export function getProviderForTrack(track: MusicTrack): MusicProvider | null {
  return getMusicProvider(track.provider);
}
