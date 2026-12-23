"use client";

import { useEffect, useState } from "react";
import { cx } from "@/components/ui";
import { formatCountdown, measureOffset } from "@/lib/client-clock";

const timeFormat = new Intl.DateTimeFormat("cs-CZ", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: process.env.NEXT_PUBLIC_APP_TIMEZONE || "Europe/Prague",
});

/** Běžící čas serveru a odpočet do otevření zápisu. */
export function OpeningClock({ opensAt, serverNow }: { opensAt: number | null; serverNow: number }) {
  // Do první synchronizace bereme čas z renderu na serveru.
  const [offset, setOffset] = useState<number | null>(null);
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    let alive = true;
    void measureOffset().then((m) => {
      if (alive) setOffset(m?.offset ?? 0);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (offset === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = Date.now() + offset;
      setNow(current);
      const remaining = opensAt === null ? Infinity : opensAt - current;
      timer = setTimeout(tick, remaining < 60_000 ? 100 : 1000 - (current % 1000) + 5);
    };
    tick();
    return () => clearTimeout(timer);
  }, [offset, opensAt]);

  const remaining = opensAt === null ? null : opensAt - now;
  const open = remaining !== null && remaining <= 0;

  return (
    <div className="mt-4 rounded-lg bg-zinc-50 px-4 py-3 ring-1 ring-inset ring-zinc-200">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-zinc-500">Čas</span>
        <span className="font-mono tabular text-zinc-900">{timeFormat.format(now)}</span>
      </div>
      {remaining !== null ? (
        <div className="mt-1 flex items-baseline justify-between gap-3">
          <span className="text-sm text-zinc-500">{open ? "Zápis je otevřen" : "Do otevření"}</span>
          {open ? (
            <span className="text-sm font-semibold text-emerald-700">Obnovte stránku</span>
          ) : (
            <span className={cx("font-mono text-xl font-semibold tabular", remaining < 10_000 ? "text-red-600" : "text-zinc-900")}>
              {formatCountdown(remaining)}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
