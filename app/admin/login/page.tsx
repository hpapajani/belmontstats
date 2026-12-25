"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Logo } from "@/components/logo";
import { loginAction } from "./actions";

export default function AdminLoginPage() {
  const [error, formAction, isPending] = useActionState(loginAction, null);

  return (
    <main className="flex min-h-screen items-center justify-center bg-navy px-4">
      <div className="w-full max-w-sm rounded-panel border border-line bg-panel p-8 text-fg shadow-xl">
        <div className="mb-6 flex justify-center text-link">
          <Link
            href="/"
            aria-label="Return to Belmont Stats home"
            className="transition hover:opacity-90"
          >
            <Logo size={44} />
          </Link>
        </div>
        <h1 className="mb-4 t-page-title text-center">
          Admin login
        </h1>
        <form action={formAction} className="space-y-4">
          <label
            htmlFor="secret"
            className="t-label flex flex-col gap-1"
          >
            Password
            <input
              id="secret"
              name="secret"
              type="password"
              required
              autoFocus
              className="min-h-12 rounded-ctl border border-muted bg-raise px-4 text-[15px] text-fg"
            />
          </label>
          <button
            type="submit"
            disabled={isPending}
            className="min-h-12 w-full rounded-ctl bg-team font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isPending ? "Signing in..." : "Sign in"}
          </button>
        </form>
        {error && (
          <p role="alert" className="t-body mt-4 text-center text-danger">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
