import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Přihlášení" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : null) ?? undefined;
  const email = typeof sp.email === "string" ? sp.email : undefined;
  if (await getCurrentUser()) redirect(next ?? "/");

  return (
    <div className="mx-auto max-w-sm pt-10 sm:pt-20">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Přihlášení</h1>
      <LoginForm defaultEmail={email} next={next} />
    </div>
  );
}
