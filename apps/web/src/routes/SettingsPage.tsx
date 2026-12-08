import { useState } from "react";
import { useNavigate } from "react-router";

import { Button } from "../components/ui/Button";
import { getAuthErrorMessage } from "../features/auth/authErrors";
import { useAuth } from "../features/auth/useAuth";
import { listMusicProviders } from "../features/music/registry";

export function SettingsPage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayName =
    typeof user?.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name
      : "Not set";

  async function handleSignOut() {
    setIsSigningOut(true);
    setError(null);
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch (signOutError) {
      setError(getAuthErrorMessage(signOutError));
      setIsSigningOut(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-zinc-50">Settings</h1>
        <p className="text-sm text-zinc-400">Manage your profile and account preferences.</p>
      </header>

      <section className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-base font-semibold text-zinc-100">Profile</h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-zinc-500">Display name</dt>
            <dd className="text-zinc-100">{displayName}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">Email</dt>
            <dd className="break-all text-zinc-100">{user?.email ?? "Unknown"}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-zinc-500">
          Editing your profile will be available in a later milestone.
        </p>
      </section>

      <section className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-base font-semibold text-zinc-100">Account</h2>
        <p className="mt-2 text-sm text-zinc-400">Sign out of TogetherTune on this device.</p>
        {error ? (
          <p
            role="alert"
            className="mt-3 rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
          >
            {error}
          </p>
        ) : null}
        <Button variant="danger" className="mt-4" isLoading={isSigningOut} onClick={handleSignOut}>
          {isSigningOut ? "Signing out…" : "Sign out"}
        </Button>
      </section>

      <section className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-base font-semibold text-zinc-100">Music providers</h2>
        <p className="mt-2 text-sm text-zinc-400">
          Playback and queues are provider-agnostic. Adding a provider only requires registering its
          catalog and playback adapter.
        </p>
        <ul className="mt-4 flex flex-col gap-2">
          {listMusicProviders().map((provider) => (
            <li
              key={provider.id}
              className="flex items-center justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2"
            >
              <span className="text-sm text-zinc-100">{provider.label}</span>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                Available
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
