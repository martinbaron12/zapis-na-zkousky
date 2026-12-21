import "server-only";

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[\s,;]+/)
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
}

/** Veřejná URL aplikace (bez lomítka na konci) – používá se v e-mailech. */
export function appUrl(): string {
  const explicit = process.env.APP_URL?.trim();
  if (explicit) {
    const withScheme = /^https?:\/\//i.test(explicit) ? explicit : `https://${explicit}`;
    return withScheme.replace(/\/+$/, "");
  }
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

export function appName(): string {
  return process.env.NEXT_PUBLIC_APP_NAME?.trim() || "Zápis na zkoušky";
}

export function adminEmails(): string[] {
  return list(process.env.ADMIN_EMAILS);
}

export function allowedEmailDomains(): string[] {
  return list(process.env.ALLOWED_EMAIL_DOMAINS).map((d) => d.replace(/^@/, ""));
}

export function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET musí být nastaven (alespoň 32 znaků).");
  }
  return "dev-only-insecure-secret-change-me-please-0123456789";
}

export const isProduction = process.env.NODE_ENV === "production";
