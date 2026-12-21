"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

export function ExamTabs({ examId, counts }: { examId: string; counts: { slots: number; booked: number; invited: number } }) {
  const pathname = usePathname();
  const base = `/admin/exams/${examId}`;
  const tabs = [
    { href: base, label: "Přehled" },
    { href: `${base}/slots`, label: "Termíny", count: counts.slots },
    { href: `${base}/bookings`, label: "Zapsaní", count: counts.booked },
    { href: `${base}/invites`, label: "Pozvánky", count: counts.invited },
  ];
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto border-b border-zinc-200" aria-label="Sekce zkoušky">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition",
              active ? "border-zinc-900 text-zinc-900" : "border-transparent text-zinc-600 hover:border-zinc-300 hover:text-zinc-900",
            )}
          >
            {t.label}
            {t.count !== undefined ? (
              <span className={cx("rounded-full px-2 py-0.5 text-xs tabular", active ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600")}>
                {t.count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
