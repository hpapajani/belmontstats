"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Logo } from "@/components/logo";
import { loginAction } from "./actions";

export default function AdminLoginPage() {
  const [error, formAction, isPending] = useActionState(loginAction, null);

  return (
    <main className="flex min-h-screen items-center justify-center bg-navy px-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-white p-8 shadow-xl">
        <div className="mb-6 flex justify-center text-navy">
          <Link
            href="/"
            aria-label="Return to Belmont Stats home"
            className="transition hover:opacity-90"
          >
            <Logo size={44} />
          </Link>
        </div>
        <h1 className="mb-4 text-center text-lg font-bold text-navy">
          Admin Login
        </h1>
        <form action={formAction} className="space-y-4">
          <label
            htmlFor="secret"
            className="flex flex-col gap-1 text-xs font-semibold text-gray-600"
          >
            Password
            <input
              id="secret"
              name="secret"
              type="password"
              required
              autoFocus
              className="min-h-12 rounded-lg border border-gray-200 bg-gray-50 px-4 text-base outline-none focus:border-maroon"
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
          <p role="alert" className="mt-4 text-center text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
