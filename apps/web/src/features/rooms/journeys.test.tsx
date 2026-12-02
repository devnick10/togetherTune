// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createRoom: vi.fn(),
  redeemInvite: vi.fn(),
  createInvite: vi.fn(),
}));

vi.mock("./api", () => mocks);

import { CreateRoomForm } from "./CreateRoomForm";
import { InvitePanel } from "./InvitePanel";
import { JoinRoomForm } from "./JoinRoomForm";

function renderJourney(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={ui} />
          <Route path="/rooms/:roomId" element={<div>Room page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("create-room journey", () => {
  it("rejects a blank name before calling the API", () => {
    renderJourney(<CreateRoomForm />);

    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    expect(screen.getByText("Room name is required.")).toBeInTheDocument();
    expect(mocks.createRoom).not.toHaveBeenCalled();
  });

  it("creates the room and navigates into it", async () => {
    mocks.createRoom.mockResolvedValue({ id: "room-1", name: "Friday session" });
    renderJourney(<CreateRoomForm />);

    fireEvent.change(screen.getByLabelText("Room name"), {
      target: { value: "Friday session" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    expect(await screen.findByText("Room page")).toBeInTheDocument();
    expect(mocks.createRoom).toHaveBeenCalledWith("Friday session", expect.anything());
  });

  it("shows a friendly message when room creation is rate limited", async () => {
    mocks.createRoom.mockRejectedValue(new Error("rate_limited"));
    renderJourney(<CreateRoomForm />);

    fireEvent.change(screen.getByLabelText("Room name"), {
      target: { value: "Friday session" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    expect(
      await screen.findByText(
        "You're doing that too often. Please wait a few minutes and try again.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Room page")).not.toBeInTheDocument();
  });
});

describe("join-room journey", () => {
  it("rejects a malformed invite code before calling the API", () => {
    renderJourney(<JoinRoomForm />);

    fireEvent.change(screen.getByLabelText("Invite code"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Join room" }));

    expect(screen.getByText("Invite code must be at least 8 characters.")).toBeInTheDocument();
    expect(mocks.redeemInvite).not.toHaveBeenCalled();
  });

  it("redeems the code and navigates to the room", async () => {
    mocks.redeemInvite.mockResolvedValue("room-42");
    renderJourney(<JoinRoomForm />);

    fireEvent.change(screen.getByLabelText("Invite code"), { target: { value: "ABC123DEF" } });
    fireEvent.click(screen.getByRole("button", { name: "Join room" }));

    expect(await screen.findByText("Room page")).toBeInTheDocument();
    expect(mocks.redeemInvite).toHaveBeenCalledWith("abc123def", expect.anything());
  });
});

describe("invite journey", () => {
  it("generates, displays, and copies an invite code", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    mocks.createInvite.mockResolvedValue("abc123def456");
    renderJourney(<InvitePanel roomId="room-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Generate invite code" }));

    const code = await screen.findByLabelText("Invite code");
    expect(code).toHaveTextContent("abc123def456");
    expect(mocks.createInvite).toHaveBeenCalledWith("room-1");

    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));

    expect(await screen.findByRole("button", { name: "Copied!" })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("abc123def456");
  });

  it("surfaces the outstanding-invite cap as a friendly message", async () => {
    mocks.createInvite.mockRejectedValue(new Error("too_many_invites"));
    renderJourney(<InvitePanel roomId="room-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Generate invite code" }));

    expect(
      await screen.findByText("This room already has the maximum number of active invites."),
    ).toBeInTheDocument();
  });
});
