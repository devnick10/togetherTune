import { NavLink } from "react-router";

import { APP_NAME } from "@togethertune/shared";

import { cn } from "../../lib/cn";

const navItems = [
  { to: "/", label: "Home", end: true },
  { to: "/people", label: "People", end: false },
  { to: "/notifications", label: "Notifications", end: false },
  { to: "/settings", label: "Settings", end: false },
] as const;

function BrandMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-6 text-violet-400"
      fill="currentColor"
    >
      <path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6Z" />
    </svg>
  );
}

export function NavBar() {
  return (
    <header className="sticky top-0 z-10 border-b border-zinc-800 bg-zinc-950/80 backdrop-blur">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <NavLink
          to="/"
          className="flex items-center gap-2 rounded-md text-base font-semibold text-zinc-50"
        >
          <BrandMark />
          <span>{APP_NAME}</span>
        </NavLink>

        <nav aria-label="Primary">
          <ul className="flex items-center gap-1">
            {navItems.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-zinc-800 text-zinc-50"
                        : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100",
                    )
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
