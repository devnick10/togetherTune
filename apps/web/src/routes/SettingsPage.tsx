import { EmptyState } from "../components/ui/EmptyState";

const sections = [
  {
    title: "Profile",
    description: "Display name, username, and avatar editing will be available here.",
  },
  {
    title: "Account",
    description: "Session and sign-out controls will be available once authentication is added.",
  },
  {
    title: "Music provider",
    description: "Connected provider status will appear here when a provider adapter exists.",
  },
];

export function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-zinc-50">Settings</h1>
        <p className="text-sm text-zinc-400">Manage your profile and account preferences.</p>
      </header>

      <div className="grid gap-4">
        {sections.map((section) => (
          <EmptyState key={section.title} title={section.title} description={section.description} />
        ))}
      </div>
    </div>
  );
}
