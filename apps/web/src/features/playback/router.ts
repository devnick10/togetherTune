import type { MusicTrack } from "@togethertune/shared";

import type { PlaybackAdapter } from "./adapter";

export type PlaybackAdapterFactory = (providerId: string) => PlaybackAdapter | null;

/**
 * Routes playback calls to the adapter registered for the current track's
 * provider. One adapter instance is kept per provider so switching tracks does
 * not reload provider SDKs unnecessarily.
 */
export class ProviderPlaybackAdapter implements PlaybackAdapter {
  private readonly adapters = new Map<string, PlaybackAdapter>();
  private activeProviderId: string | null = null;
  private onEnded: (() => void) | null = null;
  private onError: ((error: Error) => void) | null = null;

  constructor(private readonly createAdapter: PlaybackAdapterFactory) {}

  loadTrack(track: MusicTrack): void {
    const adapter = this.ensureAdapter(track.provider);
    if (!adapter) {
      throw new Error("unsupported_provider");
    }
    if (this.activeProviderId && this.activeProviderId !== track.provider) {
      this.adapters.get(this.activeProviderId)?.pause();
    }
    this.activeProviderId = track.provider;
    adapter.loadTrack(track);
  }

  play(): void {
    this.activeAdapter()?.play();
  }

  pause(): void {
    this.activeAdapter()?.pause();
  }

  seek(positionMs: number): void {
    this.activeAdapter()?.seek(positionMs);
  }

  getPositionMs(): number {
    return this.activeAdapter()?.getPositionMs() ?? 0;
  }

  isPlaying(): boolean {
    return this.activeAdapter()?.isPlaying() ?? false;
  }

  setOnEnded(callback: () => void): void {
    this.onEnded = callback;
    for (const adapter of this.adapters.values()) {
      adapter.setOnEnded(callback);
    }
  }

  setOnError(callback: (error: Error) => void): void {
    this.onError = callback;
    for (const adapter of this.adapters.values()) {
      adapter.setOnError?.(callback);
    }
  }

  destroy(): void {
    for (const adapter of this.adapters.values()) {
      adapter.destroy();
    }
    this.adapters.clear();
    this.activeProviderId = null;
    this.onEnded = null;
    this.onError = null;
  }

  private activeAdapter(): PlaybackAdapter | null {
    return this.activeProviderId ? (this.adapters.get(this.activeProviderId) ?? null) : null;
  }

  private ensureAdapter(providerId: string): PlaybackAdapter | null {
    const existing = this.adapters.get(providerId);
    if (existing) {
      return existing;
    }
    const adapter = this.createAdapter(providerId);
    if (!adapter) {
      return null;
    }
    if (this.onEnded) {
      adapter.setOnEnded(this.onEnded);
    }
    if (this.onError) {
      adapter.setOnError?.(this.onError);
    }
    this.adapters.set(providerId, adapter);
    return adapter;
  }
}
