import type { Metadata } from "next";
import Link from "next/link";
import { safeNext } from "@/lib/auth";
import { MagicForm } from "./magic-form";

export const metadata: Metadata = { title: "Přihlášení" };

/**
 * Odkaz z e-mailu jen zobrazí tlačítko – samotné přihlášení je POST. Token tak
 * „nespotřebují“ antiviry a náhledy odkazů, které e-maily otevírají automaticky.
 */
export default async function MagicPage({ searchParams }: PageProps<"/auth/magic">) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  const next = safeNext(typeof sp.next === "string" ? sp.next : null) ?? undefined;
  return (
    <div className="mx-auto max-w-sm pt-10 sm:pt-20">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Přihlášení</h1>
      {token ? (
        <MagicForm token={token} next={next} />
      ) : (
        <p className="text-sm text-zinc-600">
          Neplatný odkaz. <Link className="underline" href="/login">Přihlásit se znovu</Link>
        </p>
      )}
    </div>
  );
}
