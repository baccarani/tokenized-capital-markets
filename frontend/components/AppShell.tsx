"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

const sections = [
  { href: "/", label: "Tokenized Deposits", icon: "deposits" },
  { href: "/bonds", label: "Tokenized Bonds", icon: "bonds" },
] as const;

function SectionIcon({ kind }: { kind: "deposits" | "bonds" }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === "deposits" ? (
        <>
          <path d="m3 9 9-5 9 5H3ZM4 20h16M6 12v5m6-5v5m6-5v5" />
        </>
      ) : (
        <>
          <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5Z" />
          <path d="M14 3v5h5M9 12h6m-6 4h6" />
        </>
      )}
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  return (
    <div className="flex min-h-dvh">
      <a
        href="#page-content"
        className="sr-only z-50 rounded-lg bg-white p-3 text-sm text-blue-700 focus:not-sr-only focus:fixed focus:left-20 focus:top-3"
      >
        Skip to content
      </a>
      {mobileExpanded && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileExpanded(false)}
          className="fixed inset-0 z-30 bg-slate-900/20 md:hidden"
        />
      )}
      <div
        className={`sticky top-0 z-40 h-dvh w-16 shrink-0 transition-[width] duration-200 motion-reduce:transition-none ${collapsed ? "md:w-16" : "md:w-60"}`}
      >
        <aside
          onKeyDown={(event) => {
            if (event.key === "Escape") setMobileExpanded(false);
          }}
          className={`absolute inset-y-0 left-0 flex flex-col border-r border-slate-200 bg-white transition-[width] duration-200 motion-reduce:transition-none ${mobileExpanded ? "w-60" : "w-16"} ${collapsed ? "md:w-16" : "md:w-60"}`}
        >
          <div className="flex h-[77px] items-center gap-3 border-b border-slate-100 px-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[10px] font-bold tracking-wide text-white">
              XYZ
            </span>
            <span
              className={`${mobileExpanded ? "block" : "hidden"} ${collapsed ? "md:hidden" : "md:block"} text-sm font-semibold tracking-tight text-slate-900`}
            >
              Digital Assets
            </span>
          </div>
          <div className="flex flex-1 flex-col px-2 py-5">
            <p
              className={`${mobileExpanded ? "block" : "hidden"} ${collapsed ? "md:hidden" : "md:block"} mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400`}
            >
              Use cases
            </p>
            <nav aria-label="Use cases" className="space-y-1.5">
              {sections.map(({ href, label, icon }) => {
                const active =
                  href === "/"
                    ? pathname === "/"
                    : pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileExpanded(false)}
                    title={label}
                    aria-label={label}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${active ? "bg-blue-50 text-blue-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}
                  >
                    <span className="shrink-0">
                      <SectionIcon kind={icon} />
                    </span>
                    <span
                      className={`${mobileExpanded ? "block" : "hidden"} ${collapsed ? "md:hidden" : "md:block"} whitespace-nowrap`}
                    >
                      {label}
                    </span>
                  </Link>
                );
              })}
            </nav>
            <div className="mb-10 mt-auto border-t border-slate-100 pt-4">
              {!collapsed && (
                <p className="mb-4 hidden px-3 text-xs leading-5 text-slate-400 md:block">
                  XYZ innovation lab
                  <br />
                  <span className="text-slate-500">Proof of concept</span>
                </p>
              )}
              <button
                type="button"
                onClick={() => setCollapsed((value) => !value)}
                aria-expanded={!collapsed}
                aria-label={
                  collapsed ? "Expand navigation" : "Collapse navigation"
                }
                title={collapsed ? "Expand navigation" : "Collapse navigation"}
                className="hidden min-h-10 w-full items-center gap-3 rounded-lg px-3 text-xs font-medium text-slate-500 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 md:flex"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M9 4v16" />
                  <path d={collapsed ? "m13 9 3 3-3 3" : "m16 9-3 3 3 3"} />
                </svg>
                {!collapsed && <span>Collapse navigation</span>}
              </button>
              <button
                type="button"
                onClick={() => setMobileExpanded((value) => !value)}
                aria-expanded={mobileExpanded}
                aria-label={
                  mobileExpanded ? "Collapse navigation" : "Expand navigation"
                }
                className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-xs font-medium text-slate-500 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 md:hidden"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
                {mobileExpanded && <span>Collapse navigation</span>}
              </button>
            </div>
          </div>
        </aside>
      </div>
      <div
        id="page-content"
        tabIndex={-1}
        className="min-w-0 flex-1 outline-none"
      >
        {children}
      </div>
    </div>
  );
}
