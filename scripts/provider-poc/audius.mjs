#!/usr/bin/env node

const API_BASE = "https://api.audius.co/v1";
const USER_AGENT = "TogetherTuneM11POC/1.0";
const ORIGIN = "http://127.0.0.1:5173";

async function requestJson(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`${url} returned HTTP ${response.status}`);
  }

  return response.json();
}

async function main() {
  const search = await requestJson(`${API_BASE}/tracks/search?query=ambient&limit=10`);
  const tracks = search.data ?? [];
  const track =
    tracks.find(
      (candidate) =>
        candidate.is_streamable === true &&
        candidate.is_stream_gated !== true &&
        typeof candidate.duration === "number" &&
        candidate.duration <= 600,
    ) ?? tracks.find((candidate) => candidate.is_streamable === true);

  if (!track) {
    throw new Error("Audius search returned no streamable track");
  }

  const stream = await requestJson(`${API_BASE}/tracks/${track.id}/stream?no_redirect=true`);
  const streamUrl = stream.data;

  if (typeof streamUrl !== "string" || streamUrl.length === 0) {
    throw new Error("Audius stream resolution returned no URL");
  }

  const response = await fetch(streamUrl, {
    headers: {
      "User-Agent": USER_AGENT,
      Origin: ORIGIN,
      Range: "bytes=0-1023",
    },
  });

  if (!response.body) {
    throw new Error("Audius stream response had no body");
  }

  const reader = response.body.getReader();
  const firstChunk = await reader.read();
  await reader.cancel();

  const result = {
    checkedAt: new Date().toISOString(),
    search: {
      status: 200,
      resultCount: tracks.length,
    },
    track: {
      id: track.id,
      title: track.title,
      durationSeconds: track.duration,
      isStreamable: track.is_streamable,
      isStreamGated: track.is_stream_gated,
      license: track.license,
      permalink: track.permalink,
    },
    stream: {
      resolved: true,
      status: response.status,
      contentType: response.headers.get("content-type"),
      contentRange: response.headers.get("content-range"),
      acceptRanges: response.headers.get("accept-ranges"),
      accessControlAllowOrigin: response.headers.get("access-control-allow-origin"),
      contentDisposition: response.headers.get("content-disposition"),
      firstChunkBytes: firstChunk.value?.byteLength ?? 0,
      rangeRequestHonored: response.status === 206,
    },
  };

  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(`Audius M11 POC failed: ${error.message}`);
  process.exitCode = 1;
});
