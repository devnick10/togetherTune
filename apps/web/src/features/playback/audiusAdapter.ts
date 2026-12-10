import type { MusicTrack } from "@togethertune/shared";

import {
  AUDIUS_PROVIDER_ID,
  AudiusApiError,
  audiusTrackIdFromCatalogKey,
} from "../music/audiusApi";
import {
  prepareAudiusPlayback,
  primeAudiusTrack,
  type AudiusResolveOptions,
} from "../music/audiusSession";
import type { PlaybackAdapter } from "./adapter";

const STREAM_EXPIRY_MARGIN_MS = 15_000;

export interface AudiusPlaybackSource {
  track: MusicTrack;
  streamUrl: string;
  streamExpiresAt: number;
}

export interface AudiusAudioAdapterOptions {
  createAudio?: () => HTMLAudioElement;
  resolvePlayback?: (
    catalogKey: string,
    options?: AudiusResolveOptions,
  ) => Promise<AudiusPlaybackSource>;
}

function isAutoplayBlocked(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "NotAllowedError"
  );
}

function toPlaybackError(error: unknown): Error {
  if (error instanceof AudiusApiError) {
    switch (error.code) {
      case "unavailable":
        return new Error("Audius track unavailable.");
      case "gated":
        return new Error("Audius track gated or unavailable in your region.");
      case "rate_limited":
        return new Error("Audius rate limit reached. Try again shortly.");
      case "invalid_track":
        return new Error("invalid track");
      case "network":
      case "server":
        return new Error("Audius is unavailable. Check your connection and try again.");
      case "invalid_response":
      case "request_failed":
        return error;
    }
  }
  if (isAutoplayBlocked(error)) {
    return new Error("autoplay blocked");
  }
  return error instanceof Error ? error : new Error("playback_failed");
}

export class AudiusAudioAdapter implements PlaybackAdapter {
  private audio: HTMLAudioElement | null = null;
  private track: MusicTrack | null = null;
  private shouldPlay = false;
  private ready = false;
  private loading = false;
  private pendingSeekMs: number | null = null;
  private loadToken = 0;
  private loadController: AbortController | null = null;
  private streamExpiresAt: number | null = null;
  private refreshAttempted = false;
  private onEnded: (() => void) | null = null;
  private onError: ((error: Error) => void) | null = null;
  private readonly createAudio: () => HTMLAudioElement;
  private readonly resolvePlayback: (
    catalogKey: string,
    options?: AudiusResolveOptions,
  ) => Promise<AudiusPlaybackSource>;

  constructor(options: AudiusAudioAdapterOptions = {}) {
    this.createAudio = options.createAudio ?? (() => new Audio());
    this.resolvePlayback =
      options.resolvePlayback ??
      ((catalogKey, resolveOptions) => prepareAudiusPlayback(catalogKey, resolveOptions));
  }

  loadTrack(track: MusicTrack): void {
    if (track.provider !== AUDIUS_PROVIDER_ID) {
      throw new Error("unsupported_provider");
    }
    if (!audiusTrackIdFromCatalogKey(track.catalogKey)) {
      throw new Error("invalid_track");
    }
    this.loadToken += 1;
    this.loadController?.abort();
    this.loadController = null;
    this.teardownAudio();
    this.track = track;
    this.shouldPlay = false;
    this.ready = false;
    this.loading = false;
    this.pendingSeekMs = null;
    this.streamExpiresAt = null;
    this.refreshAttempted = false;
    const audio = this.createAudio();
    audio.preload = "auto";
    audio.addEventListener("loadedmetadata", this.handleLoadedMetadata);
    audio.addEventListener("ended", this.handleEnded);
    audio.addEventListener("error", this.handleAudioError);
    this.audio = audio;
  }

  play(): void {
    if (!this.track) {
      return;
    }
    this.shouldPlay = true;
    if (this.isStreamExpired()) {
      this.ready = false;
      void this.ensureSource(true);
      return;
    }
    if (!this.ready || !this.audio) {
      void this.ensureSource();
      return;
    }
    this.attemptPlay();
  }

  pause(): void {
    this.shouldPlay = false;
    this.audio?.pause();
  }

  seek(positionMs: number): void {
    const next = Math.max(0, positionMs);
    if (!this.ready || !this.audio) {
      this.pendingSeekMs = next;
      return;
    }
    if (!this.canSeek()) {
      return;
    }
    this.audio.currentTime = next / 1000;
  }

  getPositionMs(): number {
    if (!this.audio || !this.ready) {
      return this.pendingSeekMs ?? 0;
    }
    const seconds = this.audio.currentTime;
    return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0;
  }

  isPlaying(): boolean {
    return Boolean(this.shouldPlay && this.ready && this.audio && !this.audio.paused);
  }

  setOnEnded(callback: () => void): void {
    this.onEnded = callback;
  }

  setOnError(callback: (error: Error) => void): void {
    this.onError = callback;
  }

  destroy(): void {
    this.loadToken += 1;
    this.loadController?.abort();
    this.loadController = null;
    this.shouldPlay = false;
    this.ready = false;
    this.loading = false;
    this.pendingSeekMs = null;
    this.streamExpiresAt = null;
    this.track = null;
    this.onEnded = null;
    this.onError = null;
    this.teardownAudio();
  }

  private async ensureSource(forceRefresh = false): Promise<void> {
    const track = this.track;
    if (this.loading || !track || !this.audio) {
      return;
    }
    this.loading = true;
    const token = this.loadToken;
    this.loadController?.abort();
    const controller = new AbortController();
    this.loadController = controller;
    try {
      let source = await this.resolvePlayback(track.catalogKey, {
        signal: controller.signal,
        forceRefresh,
      });
      if (token !== this.loadToken || controller.signal.aborted || !this.audio) {
        return;
      }
      if (!forceRefresh && this.isSourceExpired(source.streamExpiresAt)) {
        source = await this.resolvePlayback(track.catalogKey, {
          signal: controller.signal,
          forceRefresh: true,
        });
        if (token !== this.loadToken || controller.signal.aborted || !this.audio) {
          return;
        }
      }
      this.streamExpiresAt = source.streamExpiresAt;
      primeAudiusTrack(source.track);
      this.ready = false;
      this.audio.src = source.streamUrl;
      this.audio.load();
    } catch (error) {
      if (controller.signal.aborted || token !== this.loadToken) {
        return;
      }
      this.loading = false;
      this.shouldPlay = false;
      this.onError?.(toPlaybackError(error));
    } finally {
      if (this.loadController === controller) {
        this.loadController = null;
      }
    }
  }

  private attemptPlay(): void {
    const audio = this.audio;
    if (!audio) {
      return;
    }
    try {
      const result = audio.play();
      if (result && typeof result.catch === "function") {
        void result.catch((error: unknown) => this.handlePlaybackFailure(error));
      }
    } catch (error) {
      this.handlePlaybackFailure(error);
    }
  }

  private handlePlaybackFailure(error: unknown): void {
    if (isAutoplayBlocked(error)) {
      this.shouldPlay = false;
      this.onError?.(toPlaybackError(error));
      return;
    }
    if (this.retryStreamOnce()) {
      return;
    }
    this.shouldPlay = false;
    this.onError?.(toPlaybackError(error));
  }

  private retryStreamOnce(): boolean {
    if (this.refreshAttempted || !this.track || !this.audio) {
      return false;
    }
    this.refreshAttempted = true;
    this.ready = false;
    this.loading = false;
    this.streamExpiresAt = null;
    this.audio.pause();
    void this.ensureSource(true);
    return true;
  }

  private isStreamExpired(): boolean {
    return this.streamExpiresAt !== null && this.isSourceExpired(this.streamExpiresAt);
  }

  private isSourceExpired(expiresAt: number): boolean {
    return expiresAt <= Date.now() + STREAM_EXPIRY_MARGIN_MS;
  }

  private canSeek(): boolean {
    const seekable = this.audio?.seekable;
    return !seekable || seekable.length > 0;
  }

  private readonly handleLoadedMetadata = (): void => {
    if (!this.audio) {
      return;
    }
    this.ready = true;
    this.loading = false;
    if (this.pendingSeekMs !== null) {
      const pending = this.pendingSeekMs;
      this.pendingSeekMs = null;
      this.seek(pending);
    }
    if (this.shouldPlay) {
      this.attemptPlay();
    }
  };

  private readonly handleEnded = (): void => {
    this.shouldPlay = false;
    this.onEnded?.();
  };

  private readonly handleAudioError = (): void => {
    if (!this.audio || this.audio.error?.code === 1) {
      return;
    }
    if (this.retryStreamOnce()) {
      return;
    }
    this.shouldPlay = false;
    this.onError?.(new Error("Audius stream failed."));
  };

  private teardownAudio(): void {
    const audio = this.audio;
    if (!audio) {
      return;
    }
    audio.removeEventListener("loadedmetadata", this.handleLoadedMetadata);
    audio.removeEventListener("ended", this.handleEnded);
    audio.removeEventListener("error", this.handleAudioError);
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    this.audio = null;
  }
}
