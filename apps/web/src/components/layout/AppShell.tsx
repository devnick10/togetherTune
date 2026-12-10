import { Outlet } from "react-router";

import { NavBar } from "./NavBar";

export function AppShell() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-20 focus:rounded-md focus:bg-violet-500 focus:px-3 focus:py-1.5 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to content
      </a>

      <NavBar />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6"
      >
        <Outlet />
      </main>

      <footer className="border-t border-zinc-900 px-4 py-4 text-center text-xs text-zinc-500 sm:px-6">
        TogetherTune — listen together, wherever you are.
      </footer>
    </div>
  );
}
