"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { createSession, destroySession, getCurrentUser, safeNext } from "@/lib/auth";
import { requestLoginCode, verifyLoginCode, verifyMagicLink } from "@/lib/login";
import { clientIp } from "@/lib/request";

export type FormState = { error?: string; message?: string } | null;

export async function requestCodeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "");
  const next = safeNext(String(formData.get("next") ?? ""));
  const result = await requestLoginCode(email, await clientIp(), next);
  if (!result.ok) return { error: result.error };
  const params = new URLSearchParams({ email: result.email });
  if (next) params.set("next", next);
  redirect(`/login/verify?${params.toString()}`);
}

export async function resendCodeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "");
  const next = safeNext(String(formData.get("next") ?? ""));
  const result = await requestLoginCode(email, await clientIp(), next);
  if (!result.ok) return { error: result.error };
  refresh();
  return { message: "Nový kód odeslán." };
}

export async function verifyCodeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "");
  const code = String(formData.get("code") ?? "");
  const next = safeNext(String(formData.get("next") ?? ""));
  const result = await verifyLoginCode(email, code);
  if (!result.ok) return { error: result.error };
  await createSession(result.userId);
  redirect(next ?? "/");
}

export async function magicLinkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const next = safeNext(String(formData.get("next") ?? ""));
  const result = await verifyMagicLink(token);
  if (!result.ok) return { error: result.error };
  await createSession(result.userId);
  redirect(next ?? "/");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

export async function logoutEverywhereAction(): Promise<void> {
  const user = await getCurrentUser();
  if (user) await db.delete(sessions).where(eq(sessions.userId, user.id));
  await destroySession();
  redirect("/login");
}

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (name.length > 100) return { error: "Jméno je příliš dlouhé." };
  await db.update(users).set({ name: name || null }).where(eq(users.id, user.id));
  return { message: "Uloženo." };
}
