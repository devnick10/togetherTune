import type { MusicTrack } from "@togethertune/shared";
import { useEffect, useMemo, useState } from "react";

import {
  classifyOperationalError,
  errorCodeOf,
  errorNameOf,
  logOperationalEvent,
} from "../../lib/operationalLog";
import { getMusicProvider, resolveMusicTrack } from "./registry";

export type ResolvedTrackMap = Readonly<Record<string, MusicTrack | null>>;

export function useMusicTracks(
  catalogKeys: readonly (string | null | undefined)[],
): ResolvedTrackMap {
  const signature = catalogKeys.filter((key): key is string => Boolean(key)).join("\u0000");
  const keys = useMemo(
    () => (signature.length > 0 ? Array.from(new Set(signature.split("\u0000"))) : []),
    [signature],
  );
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const resolvable = keys.filter((key) => {
      const track = resolveMusicTrack(key);
      const provider = track ? getMusicProvider(track.provider) : null;
      return provider?.resolveTrackAsync !== undefined;
    });
    if (resolvable.length === 0) {
      return;
    }
    void Promise.all(
      resolvable.map(async (key) => {
        const track = resolveMusicTrack(key);
        const provider = track ? getMusicProvider(track.provider) : null;
        if (!provider?.resolveTrackAsync) {
          return;
        }
        try {
          await provider.resolveTrackAsync(key, controller.signal);
        } catch (err) {
          if (controller.signal.aborted) {
            return;
          }
          logOperationalEvent("provider.resolve_failed", {
            channel: "music",
            operation: "resolve_track",
            provider: track?.provider,
            reason: classifyOperationalError(err),
            errorName: errorNameOf(err),
            errorCode: errorCodeOf(err),
          });
          return;
        }
      }),
    ).then(() => {
      if (active) {
        setRevision((current) => current + 1);
      }
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [keys]);

  return useMemo(() => {
    const map: Record<string, MusicTrack | null> = {};
    for (const key of keys) {
      map[key] = resolveMusicTrack(key);
    }
    return map;
  }, [keys, revision]);
}
