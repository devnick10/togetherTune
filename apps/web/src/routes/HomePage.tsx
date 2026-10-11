import { EmptyState } from "../components/ui/EmptyState";

export function HomePage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-zinc-50">Your listening</h1>
        <p className="text-sm text-zinc-400">
          Create a private room or join one with an invite to start listening together.
        </p>
      </header>

      <EmptyState
        title="No active listening room"
        description="Room creation, invitations, and recent sessions will appear here once the rooms and realtime milestones are implemented."
      />
    </div>
  );
}
