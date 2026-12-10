import type { MusicTrack } from "@togethertune/shared";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import {
  classifyOperationalError,
  errorCodeOf,
  errorNameOf,
  logOperationalEvent,
} from "../../lib/operationalLog";
import { getSearchableMusicProviders } from "../../features/music/registry";
import { TrackSourceLink } from "./TrackSourceLink";

type AudiusSearchProps = {
  onPick: (track: MusicTrack) => void;
  actionLabel: (track: MusicTrack) => string;
  buttonLabel?: string;
  disabled?: boolean;
};

export function AudiusSearch({
  onPick,
  actionLabel,
  buttonLabel = "+ Add",
  disabled = false,
}: AudiusSearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MusicTrack[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const inputId = useId();

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
    };
  }, []);

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isSearching) {
      return;
    }
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setIsSearching(true);
    setError(null);
    try {
      const providers = getSearchableMusicProviders();
      const pages = await Promise.all(
        providers.map((provider) => provider.search?.(trimmed, controller.signal) ?? []),
      );
      if (controller.signal.aborted) {
        return;
      }
      setResults(pages.flat());
      if (pages.every((page) => page.length === 0)) {
        setError("No playable Audius tracks matched that search.");
      }
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      logOperationalEvent("provider.search_failed", {
        channel: "music",
        operation: "search",
        provider: "audius",
        reason: classifyOperationalError(err),
        errorName: errorNameOf(err),
        errorCode: errorCodeOf(err),
      });
      setResults([]);
      setError(err instanceof Error ? err.message : "Audius search failed.");
    } finally {
      if (!controller.signal.aborted) {
        setIsSearching(false);
      }
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Search Audius</p>
      <form onSubmit={handleSearch} className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor={inputId}>
          Search Audius
        </label>
        <input
          id={inputId}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search Audius tracks"
          autoComplete="off"
          disabled={disabled || isSearching}
          className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || isSearching || query.trim().length === 0}
          className="shrink-0 rounded-md border border-zinc-700 px-3 py-2 text-xs text-zinc-300 transition-colors hover:border-violet-700 hover:text-violet-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isSearching ? "Searching…" : "Search"}
        </button>
      </form>
      {error ? <p className="text-xs text-amber-300">{error}</p> : null}
      {results.length > 0 ? (
        <ul aria-label="Audius search results" className="flex flex-col gap-1.5">
          {results.map((track) => (
            <li
              key={track.catalogKey}
              className="flex min-w-0 items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm text-zinc-100">{track.title}</p>
                <p className="truncate text-[11px] text-zinc-500">
                  {track.artist ?? "Audius artist"}
                  <TrackSourceLink track={track} prefix=" · " />
                </p>
              </div>
              <button
                type="button"
                onClick={() => onPick(track)}
                disabled={disabled}
                aria-label={actionLabel(track)}
                className="shrink-0 rounded-md px-2 py-1 text-xs text-violet-300 transition-colors hover:bg-violet-950/50 hover:text-violet-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {buttonLabel}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
