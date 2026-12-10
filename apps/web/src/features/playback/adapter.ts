import { SAMPLE_PROVIDER_ID, getSampleTrack } from "@togethertune/shared";
import type { MusicTrack, SampleTrack } from "@togethertune/shared";

export interface PlaybackAdapter {
  loadTrack(track: MusicTrack): void;
  play(): void;
  pause(): void;
  seek(positionMs: number): void;
  getPositionMs(): number;
  isPlaying(): boolean;
  setOnEnded(callback: () => void): void;
  setOnError?(callback: (error: Error) => void): void;
  destroy(): void;
}

/**
 * Provider-independent sample-audio adapter backed by the Web Audio API.
 * Each sample track is a generated tone, so no external audio files or media
 * streaming are involved and there is no licensing dependency.
 */
export class SampleAudioAdapter implements PlaybackAdapter {
  private audioContext: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private sample: SampleTrack | null = null;
  private positionMs = 0;
  private startedAt = 0;
  private playing = false;
  private endTimer: number | null = null;
  private onEnded: (() => void) | null = null;

  loadTrack(track: MusicTrack): void {
    if (track.provider !== SAMPLE_PROVIDER_ID) {
      throw new Error("unsupported_provider");
    }
    const sample = getSampleTrack(track.catalogKey);
    if (!sample) {
      throw new Error("invalid_track");
    }
    this.stopCurrent();
    this.sample = sample;
    this.positionMs = 0;
    this.playing = false;
    this.clearEndTimer();
  }

  play(): void {
    const sample = this.sample;
    if (!sample || this.playing) {
      return;
    }
    this.ensureAudioContext();
    this.startOscillator();
    this.playing = true;
    this.startedAt = Date.now();
    this.scheduleEnd(sample.durationMs - this.positionMs);
  }

  pause(): void {
    if (!this.playing) {
      return;
    }
    this.positionMs = this.getPositionMs();
    this.playing = false;
    this.stopOscillator();
    this.clearEndTimer();
  }

  seek(positionMs: number): void {
    const sample = this.sample;
    const clamped = Math.max(0, Math.min(positionMs, sample ? sample.durationMs : positionMs));
    this.positionMs = clamped;
    if (this.playing) {
      this.stopOscillator();
      this.startOscillator();
      this.startedAt = Date.now();
      this.scheduleEnd((sample?.durationMs ?? 0) - clamped);
    }
  }

  getPositionMs(): number {
    if (!this.playing || !this.startedAt) {
      return this.positionMs;
    }
    const elapsed = Date.now() - this.startedAt;
    const cap = this.sample ? this.sample.durationMs : Number.MAX_SAFE_INTEGER;
    return Math.max(0, Math.min(cap, this.positionMs + elapsed));
  }

  isPlaying(): boolean {
    return this.playing;
  }

  setOnEnded(callback: () => void): void {
    this.onEnded = callback;
  }

  destroy(): void {
    this.clearEndTimer();
    this.stopOscillator();
    if (this.audioContext) {
      void this.audioContext.close();
      this.audioContext = null;
    }
    this.playing = false;
  }

  private ensureAudioContext(): void {
    if (!this.audioContext) {
      this.audioContext = new AudioContext();
    }
    if (this.audioContext.state === "suspended") {
      void this.audioContext.resume();
    }
  }

  private startOscillator(): void {
    const sample = this.sample;
    if (!this.audioContext || !sample) {
      return;
    }
    const oscillator = this.audioContext.createOscillator();
    const gain = this.audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = sample.frequencyHz;
    gain.gain.value = 0.16;
    oscillator.connect(gain);
    gain.connect(this.audioContext.destination);
    oscillator.start();
    this.oscillator = oscillator;
    this.gain = gain;
  }

  private stopOscillator(): void {
    if (this.oscillator) {
      try {
        this.oscillator.stop();
      } catch {
        // already stopped
      }
      this.oscillator.disconnect();
      this.oscillator = null;
    }
    if (this.gain) {
      this.gain.disconnect();
      this.gain = null;
    }
  }

  private scheduleEnd(afterMs: number): void {
    this.clearEndTimer();
    if (afterMs > 0) {
      this.endTimer = window.setTimeout(() => {
        this.playing = false;
        this.stopOscillator();
        this.positionMs = this.getPositionMs();
        this.onEnded?.();
      }, afterMs);
    }
  }

  private clearEndTimer(): void {
    if (this.endTimer !== null) {
      window.clearTimeout(this.endTimer);
      this.endTimer = null;
    }
  }

  private stopCurrent(): void {
    this.stopOscillator();
    this.playing = false;
  }
}
