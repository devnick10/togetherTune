import { EmptyState } from "../components/ui/EmptyState";
import { useAuth } from "../features/auth/useAuth";

function getDisplayName(user: { email?: string; user_metadata?: Record<string, unknown> } | null) {
  const metadataName = user?.user_metadata?.display_name;
  if (typeof metadataName === "string" && metadataName.trim().length > 0) {
    return metadataName;
  }
  return user?.email ?? "there";
}

export function HomePage() {
  const { user } = useAuth();
  const displayName = getDisplayName(user);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-zinc-50">Welcome, {displayName}</h1>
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
