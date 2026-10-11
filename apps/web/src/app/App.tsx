import { APP_NAME, MAX_ROOM_MEMBERS } from "@togethertune/shared";

export function App() {
  return (
    <main className="app-shell">
      <h1>{APP_NAME}</h1>
      <p>Listen together, wherever you are.</p>
      <p className="app-shell__note">
        Private listening rooms support up to {MAX_ROOM_MEMBERS} members.
      </p>
    </main>
  );
}
