"use client";

import { LoadingSpinner } from "@/components/ui/loading-spinner";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import AdminSignIn from "@/components/admin-sign-in";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const pathname = usePathname();

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0f0f0f]">
        <LoadingSpinner label="Loading admin" />
      </main>
    );
  }

  // Signed out is not the same as not allowed. Offer a way in rather than a
  // dead end — signing in here re-renders this layout and mounts whichever
  // /admin page was originally requested.
  if (!isAuthenticated) {
    return <AdminSignIn />;
  }

  // Signed in, but without the role. Name the account: the usual cause is a
  // lead signed into the wrong Google account, or one whose admin role simply
  // hasn't been granted yet, and neither is helped by "you don't have access".
  if (!user?.roles?.includes("admin")) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0f0f0f] px-6">
        <div className="max-w-md rounded-3xl border border-white/12 bg-[#161616] p-8 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-gdg-red">
            Admin only
          </p>
          <h1 className="mt-4 text-2xl font-bold text-gdg-cream">
            This account isn&apos;t an admin
          </h1>
          <p className="mt-3 text-sm text-white/55">
            You&apos;re signed in as{" "}
            <span className="font-medium text-gdg-cream">{user?.email}</span>,
            which doesn&apos;t have admin access. Ask a team lead to grant it,
            or sign in with a different account.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => logout()}
              className="rounded-full bg-gdg-cream px-6 py-3 text-sm font-semibold text-[#0f0f0f]"
            >
              Sign in as someone else
            </button>
            <Link
              href="/"
              className="rounded-full border border-white/15 px-6 py-3 text-sm font-semibold text-gdg-cream hover:bg-white/5"
            >
              Back home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0f0f0f] px-6 pb-24 pt-36">
      <div className="mx-auto max-w-5xl">
        <div className="border-b border-white/12 pb-6">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-gdg-blue">GDG Babcock</p>
          <h1 className="mt-3 text-3xl font-bold text-gdg-cream sm:text-4xl">Admin dashboard</h1>
          <nav aria-label="Admin navigation" className="mt-6 flex flex-wrap gap-2">
            {[
              { href: "/admin", label: "Events", active: pathname === "/admin" || pathname.startsWith("/admin/events/") },
              { href: "/admin/users", label: "Users", active: pathname.startsWith("/admin/users") },
              { href: "/admin/analytics", label: "Analytics", active: pathname.startsWith("/admin/analytics") },
              { href: "/studio", label: "Studio", active: false },
            ].map(({ href, label, active }) => (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gdg-blue ${active ? "bg-gdg-cream text-[#0f0f0f]" : "text-white/65 hover:bg-white/10 hover:text-white"}`}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
        {children}
      </div>
    </main>
  );
}
