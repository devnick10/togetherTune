// @vitest-environment jsdom
import type { QueueSnapshot } from "@togethertune/shared";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { QueuePanel } from "./QueuePanel";

const snapshot: QueueSnapshot = {
  revision: 3,
  updatedByName: "Bob",
  updatedAt: "2026-01-01T00:03:00.000Z",
  entries: [
    {
      id: "11111111-1111-1111-1111-111111111111",
      position: 1,
      trackId: "sample-tone-220",
      addedBy: "00000000-0000-0000-0000-000000000001",
      addedByName: "Alice",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "22222222-2222-2222-2222-222222222222",
      position: 2,
      trackId: "sample-tone-440",
      addedBy: "00000000-0000-0000-0000-000000000002",
      addedByName: "Bob",
      createdAt: "2026-01-01T00:01:00.000Z",
    },
    {
      id: "33333333-3333-3333-3333-333333333333",
      position: 3,
      trackId: "sample-tone-660",
      addedBy: "00000000-0000-0000-0000-000000000001",
      addedByName: "Alice",
      createdAt: "2026-01-01T00:02:00.000Z",
    },
  ],
};

function renderPanel(overrides: Partial<Parameters<typeof QueuePanel>[0]> = {}) {
  const props = {
    snapshot,
    isPending: false,
    error: null,
    isLive: true,
    onEnqueue: vi.fn(),
    onEnqueueNext: vi.fn(),
    onPlayNow: vi.fn(),
    onRemove: vi.fn(),
    onReorder: vi.fn(),
    onResync: vi.fn(),
    ...overrides,
  };
  const result = render(<QueuePanel {...props} />);
  return { ...result, props };
}

describe("QueuePanel", () => {
  it("shows queue authors and the last editor", () => {
    renderPanel();

    expect(screen.getAllByText("Added by Alice")).toHaveLength(2);
    expect(screen.getByText("Added by Bob")).toBeInTheDocument();
    expect(screen.getByText("Last change by Bob")).toBeInTheDocument();
  });

  it("supports play next, append, play now, and button reordering", () => {
    const { props } = renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Play Deep tone (220 Hz) next in queue" }));
    expect(props.onEnqueueNext).toHaveBeenCalledWith("sample-tone-220");

    fireEvent.click(screen.getByRole("button", { name: "Add Middle tone (440 Hz) to queue" }));
    expect(props.onEnqueue).toHaveBeenCalledWith("sample-tone-440");

    fireEvent.click(screen.getByRole("button", { name: "Play Deep tone (220 Hz) now" }));
    expect(props.onPlayNow).toHaveBeenCalledWith("sample-tone-220");

    fireEvent.click(screen.getByRole("button", { name: "Move Middle tone (440 Hz) up" }));
    expect(props.onReorder).toHaveBeenCalledWith([
      "22222222-2222-2222-2222-222222222222",
      "11111111-1111-1111-1111-111111111111",
      "33333333-3333-3333-3333-333333333333",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Remove Bright tone (660 Hz) from queue" }));
    expect(props.onRemove).toHaveBeenCalledWith("33333333-3333-3333-3333-333333333333");
  });

  it("reorders by drag and drop", () => {
    const { props } = renderPanel();
    const rows = screen.getAllByRole("listitem");
    const firstRow = rows[0];
    const lastRow = rows[2];
    const data = new Map<string, string>();
    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      setData: (format: string, value: string) => data.set(format, value),
      getData: (format: string) => data.get(format) ?? "",
    };

    if (!firstRow || !lastRow) {
      throw new Error("Expected queue rows");
    }

    fireEvent.dragStart(within(firstRow).getByTitle("Drag to reorder"), { dataTransfer });
    fireEvent.dragOver(lastRow, { dataTransfer });
    fireEvent.drop(lastRow, { dataTransfer });

    expect(props.onReorder).toHaveBeenCalledWith([
      "22222222-2222-2222-2222-222222222222",
      "33333333-3333-3333-3333-333333333333",
      "11111111-1111-1111-1111-111111111111",
    ]);
  });

  it("shows sync errors and retries", () => {
    const { props } = renderPanel({
      error: "Network error. Check your connection and try again.",
    });

    expect(
      screen.getByText("Network error. Check your connection and try again."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry sync" }));
    expect(props.onResync).toHaveBeenCalled();
  });
});
