// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { TextField } from "./TextField";

describe("Button", () => {
  it("fires click handlers when enabled", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Join room</Button>);

    fireEvent.click(screen.getByRole("button", { name: "Join room" }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("is disabled and marked busy while loading", () => {
    const onClick = vi.fn();
    render(
      <Button isLoading onClick={onClick}>
        Joining
      </Button>,
    );
    const button = screen.getByRole("button");

    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toBeInTheDocument();

    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("stays inert when explicitly disabled", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Join room
      </Button>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Join room" }));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("ErrorState", () => {
  it("exposes the error as an alert with a working retry action", () => {
    const onRetry = vi.fn();
    render(
      <ErrorState
        title="Couldn't load rooms"
        description="Check your connection."
        action={<Button onClick={onRetry}>Retry</Button>}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load rooms");
    expect(screen.getByText("Check your connection.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("uses friendly defaults when no copy is provided", () => {
    render(<ErrorState />);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
  });
});

describe("EmptyState", () => {
  it("renders the title, explanation, and action", () => {
    render(
      <EmptyState
        title="No rooms yet"
        description="Create one to get started."
        action={<Button>New room</Button>}
      />,
    );

    expect(screen.getByRole("heading", { name: "No rooms yet" })).toBeInTheDocument();
    expect(screen.getByText("Create one to get started.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New room" })).toBeInTheDocument();
  });
});

describe("TextField", () => {
  it("associates its label and reports typed values", () => {
    const onValueChange = vi.fn();
    render(<TextField id="room-name" label="Room name" onValueChange={onValueChange} />);
    const input = screen.getByLabelText("Room name");

    fireEvent.change(input, { target: { value: "Listening room" } });

    expect(onValueChange).toHaveBeenCalledWith("Listening room");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("announces validation errors and hints through aria-describedby", () => {
    render(
      <TextField
        id="email"
        label="Email"
        error="Enter a valid email."
        hint="We never share it."
        onValueChange={() => {}}
      />,
    );
    const input = screen.getByLabelText("Email");

    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "email-error email-hint");
    expect(screen.getByText("Enter a valid email.")).toHaveAttribute("id", "email-error");
    expect(screen.getByText("We never share it.")).toHaveAttribute("id", "email-hint");
  });
});
