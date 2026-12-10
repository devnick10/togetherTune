import { SAMPLE_PROVIDER_ID } from "@togethertune/shared";
import type { MusicTrack } from "@togethertune/shared";

import { getMusicProvider } from "../../features/music/registry";

type TrackSourceLinkProps = {
  track: MusicTrack | null | undefined;
  className?: string;
  prefix?: string;
};

function sourceLinkForTrack(track: MusicTrack | null | undefined) {
  if (!track || track.provider === SAMPLE_PROVIDER_ID) {
    return null;
  }
  const sourceUrl = track.sourceUrl?.trim();
  if (!sourceUrl) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(sourceUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return null;
  }
  const label = getMusicProvider(track.provider)?.label ?? "source";
  return { href: url.toString(), label };
}

export function TrackSourceLink({ track, className, prefix }: TrackSourceLinkProps) {
  const link = sourceLinkForTrack(track);
  if (!link) {
    return null;
  }
  return (
    <>
      {prefix ? <span aria-hidden="true">{prefix}</span> : null}
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open ${track?.title ?? "track"} on ${link.label}`}
        className={
          className ??
          "text-violet-400 underline-offset-2 transition-colors hover:text-violet-300 hover:underline"
        }
      >
        via {link.label}
      </a>
    </>
  );
}
