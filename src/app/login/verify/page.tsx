import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { devLoginCode } from "@/lib/login";
import { isValidEmail, normalizeEmail } from "@/lib/emails-parse";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Kód" };

export default async function VerifyPage({ searchParams }: PageProps<"/login/verify">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : null) ?? undefined;
  const email = normalizeEmail(typeof sp.email === "string" ? sp.email : "");
  if (await getCurrentUser()) redirect(next ?? "/");
  if (!isValidEmail(email)) redirect("/login");
  const devCode = devLoginCode(email);

  return (
    <div className="mx-auto max-w-sm pt-10 sm:pt-20">
      <h1 className="text-2xl font-bold tracking-tight">Zadejte kód</h1>
      <p className="mb-6 mt-2 text-sm text-zinc-600">
        Poslali jsme ho na <strong className="text-zinc-900">{email}</strong>.
      </p>
      {devCode ? (
        <p className="-mt-3 mb-6 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
          Lokální vývoj (e-maily se neposílají): kód je <strong className="font-mono">{devCode}</strong>
        </p>
      ) : null}
      <VerifyForm email={email} next={next} />
      <p className="mt-6 text-sm">
        <Link href={`/login?${new URLSearchParams(next ? { next } : {})}`} className="text-zinc-500 hover:text-zinc-900">
          ← Jiný e-mail
        </Link>
      </p>
    </div>
  );
}
