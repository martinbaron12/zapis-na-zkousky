import type { Metadata } from "next";
import Link from "next/link";
import { setThemeAction } from "@/actions/settings";
import { SubmitButton } from "@/components/form-controls";
import { cx } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { appName } from "@/lib/config";
import { getTheme } from "@/lib/settings";
import { THEMES } from "@/lib/themes";

export const metadata: Metadata = { title: "Nastavení" };

export default async function AdminSettingsPage() {
  await requireAdmin();
  const active = await getTheme();

  return (
    <div>
      <Link href="/admin" className="text-sm text-zinc-500 hover:text-zinc-900">← Zkoušky</Link>
      <h1 className="mb-1 mt-3 text-2xl font-bold tracking-tight">Nastavení</h1>
      <p className="mb-6 text-sm text-zinc-500">Vzhled platí pro celou aplikaci, pro všechny uživatele.</p>

      <div className="grid gap-4 sm:grid-cols-2">
        {THEMES.map((t) => {
          const isActive = t.id === active;
          return (
            <form
              key={t.id}
              action={setThemeAction}
              className={cx(
                "overflow-hidden rounded-xl bg-white ring-1",
                isActive ? "ring-2 ring-brand-600" : "ring-zinc-200",
              )}
            >
              <input type="hidden" name="theme" value={t.id} />
              <ThemePreview theme={t.id} />
              <div className="flex items-center justify-between gap-3 border-t border-zinc-200 px-4 py-3">
                <div className="min-w-0">
                  <div className="font-semibold text-zinc-900">{t.name}</div>
                  <div className="truncate text-xs text-zinc-500">{t.description}</div>
                </div>
                {isActive ? (
                  <span className="text-sm font-medium text-zinc-500">Aktivní</span>
                ) : (
                  <SubmitButton variant="secondary" size="sm" pendingText="Měním…">
                    Použít
                  </SubmitButton>
                )}
              </div>
            </form>
          );
        })}
      </div>
    </div>
  );
}

/** Zmenšená ukázka stránky v daném vzhledu (proměnné se přepočítají na tomto prvku). */
function ThemePreview({ theme }: { theme: string }) {
  return (
    <div data-theme={theme} aria-hidden className="pointer-events-none select-none bg-zinc-50">
      <div className="flex h-9 items-center border-t-[3px] border-b border-t-brand-600 border-b-zinc-200 bg-white px-3">
        <span className="font-heading text-sm font-semibold text-zinc-900">{appName()}</span>
        <span className="ml-auto text-xs text-zinc-500">Odhlásit</span>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex items-center gap-2">
          <h3 className="text-xl font-bold tracking-tight text-zinc-900">Matematika</h3>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
            Otevřeno
          </span>
        </div>
        <p className="text-sm text-zinc-600">Ústní zkouška · učebna 204</p>
        <div className="grid grid-cols-4 gap-1.5">
          {["8:00", "8:15", "8:30", "8:45"].map((time, i) => (
            <div
              key={time}
              className={cx(
                "rounded-lg py-1.5 text-center text-xs font-semibold tabular ring-1 ring-inset",
                i === 1
                  ? "bg-brand-600 text-white ring-brand-600"
                  : i === 2
                    ? "bg-zinc-100 text-zinc-400 ring-zinc-200 line-through"
                    : "bg-white text-zinc-800 ring-zinc-300",
              )}
            >
              {time}
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <span className="inline-flex h-8 items-center rounded-lg bg-brand-600 px-3 text-sm font-semibold text-white">
            Zapsat se
          </span>
          <span className="inline-flex h-8 items-center rounded-lg bg-white px-3 text-sm font-semibold text-zinc-800 ring-1 ring-inset ring-zinc-300">
            Zrušit
          </span>
        </div>
      </div>
    </div>
  );
}
