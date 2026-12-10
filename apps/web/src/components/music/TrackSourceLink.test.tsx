// @vitest-environment jsdom
import type { MusicTrack } from "@togethertune/shared";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TrackSourceLink } from "./TrackSourceLink";

function track(overrides: Partial<MusicTrack> = {}): MusicTrack {
  return {
    provider: "audius",
    catalogKey: "audius:YmJWK",
    title: "Test track",
    artist: "Test artist",
    durationMs: 60_000,
    artworkUrl: null,
    sourceUrl: "https://audius.co/artist/test-track",
    ...overrides,
  };
}

describe("TrackSourceLink", () => {
  it("renders a safe external link for provider tracks", () => {
    render(<TrackSourceLink track={track()} />);

    const link = screen.getByRole("link", { name: "Open Test track on Audius" });
    expect(link).toHaveAttribute("href", "https://audius.co/artist/test-track");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent("via Audius");
  });

  it("omits the link when the source URL is unavailable or unsafe", () => {
    const { rerender } = render(<TrackSourceLink track={track({ sourceUrl: null })} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();

    rerender(<TrackSourceLink track={track({ sourceUrl: "javascript:alert(1)" })} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("omits the link for Sample tracks even when a source URL exists", () => {
    render(
      <TrackSourceLink track={track({ provider: "sample", sourceUrl: "https://example.com" })} />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
