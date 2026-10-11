import { Link } from "react-router";

import { APP_NAME } from "@togethertune/shared";

import type { ReactNode } from "react";

type AuthLayoutProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
};

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <Link
          to="/"
          className="mb-6 block text-center text-lg font-semibold tracking-tight text-zinc-50"
        >
          {APP_NAME}
        </Link>

        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 shadow-lg shadow-black/20">
          <header className="mb-5 flex flex-col gap-1">
            <h1 className="text-xl font-semibold text-zinc-50">{title}</h1>
            {subtitle ? <p className="text-sm text-zinc-400">{subtitle}</p> : null}
          </header>

          {children}
        </div>

        {footer ? <div className="mt-5 text-center text-sm text-zinc-400">{footer}</div> : null}
      </div>
    </main>
  );
}
