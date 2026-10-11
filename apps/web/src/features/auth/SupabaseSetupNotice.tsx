export function SupabaseSetupNotice() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-6 py-12">
      <h1 className="text-2xl font-semibold text-zinc-50">TogetherTune needs configuration</h1>
      <p className="text-sm text-zinc-400">
        Supabase is not configured, so authentication and realtime features are disabled. Copy the
        environment template and add your project credentials.
      </p>
      <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-xs text-zinc-300">
        <code>{`cp .env.example .env

# then set:
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key`}</code>
      </pre>
      <p className="text-sm text-zinc-400">
        Only the public anon key belongs here. Never put the service-role key or any other secret in
        a <code className="text-zinc-200">VITE_</code> variable — it is embedded in the browser
        bundle.
      </p>
    </main>
  );
}
