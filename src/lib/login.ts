import "server-only";
import { and, count, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { examInvites, loginTokens, users } from "@/db/schema";
import { adminEmails, allowedEmailDomains, appUrl } from "./config";
import { hmac, randomCode, randomToken, safeEqualHex, sha256 } from "./crypto";
import { isValidEmail, normalizeEmail } from "./emails-parse";
import { emailProvider, sendEmail } from "./email/send";
import { loginCodeEmail } from "./email/templates";

const CODE_TTL_MS = 15 * 60_000;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 30_000;
const MAX_PER_EMAIL_PER_HOUR = 6;
const MAX_PER_IP_PER_HOUR = 30;

/** Jen pro lokální vývoj bez e-mailu: poslední kód podle e-mailu (zobrazí se na stránce). */
function devCodes(): Map<string, string> {
  const g = globalThis as unknown as { __devLoginCodes?: Map<string, string> };
  g.__devLoginCodes ??= new Map();
  return g.__devLoginCodes;
}

export function devLoginCode(email: string): string | null {
  if (process.env.NODE_ENV === "production" || emailProvider() !== "console") return null;
  return devCodes().get(email) ?? null;
}

export type LoginRequestResult = { ok: true; email: string } | { ok: false; error: string };
export type LoginVerifyResult = { ok: true; userId: string } | { ok: false; error: string };

function codeHash(email: string, code: string) {
  return hmac(`login:${email}:${code}`);
}

/** Smí se tento e-mail přihlásit? (omezení domén je volitelné) */
async function isEmailAllowed(email: string): Promise<boolean> {
  if (adminEmails().includes(email)) return true;
  const domains = allowedEmailDomains();
  if (domains.length === 0) return true;
  const domain = email.split("@")[1] ?? "";
  if (domains.includes(domain)) return true;
  // Výjimka: existující uživatel nebo někdo výslovně pozvaný na zkoušku.
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) return true;
  const [invite] = await db
    .select({ id: examInvites.id })
    .from(examInvites)
    .where(eq(examInvites.email, email))
    .limit(1);
  return Boolean(invite);
}

export async function requestLoginCode(rawEmail: string, ip: string | null, next: string | null): Promise<LoginRequestResult> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) return { ok: false, error: "Zadejte platný e-mail." };

  if (!(await isEmailAllowed(email))) {
    const domains = allowedEmailDomains();
    return {
      ok: false,
      error: `Přihlásit se lze jen školním e-mailem (${domains.map((d) => "@" + d).join(", ")}).`,
    };
  }

  const now = Date.now();
  const hourAgo = new Date(now - 3_600_000);

  const [recent] = await db
    .select({ createdAt: loginTokens.createdAt })
    .from(loginTokens)
    .where(eq(loginTokens.email, email))
    .orderBy(sql`${loginTokens.createdAt} desc`)
    .limit(1);
  if (recent && now - recent.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    const wait = Math.ceil((RESEND_COOLDOWN_MS - (now - recent.createdAt.getTime())) / 1000);
    return { ok: false, error: `Kód jsme právě poslali. Nový si můžete vyžádat za ${wait} s.` };
  }

  const [{ value: perEmail }] = await db
    .select({ value: count() })
    .from(loginTokens)
    .where(and(eq(loginTokens.email, email), gt(loginTokens.createdAt, hourAgo)));
  if (perEmail >= MAX_PER_EMAIL_PER_HOUR) {
    return { ok: false, error: "Příliš mnoho pokusů. Zkuste to znovu za hodinu." };
  }
  if (ip) {
    const [{ value: perIp }] = await db
      .select({ value: count() })
      .from(loginTokens)
      .where(and(eq(loginTokens.ip, ip), gt(loginTokens.createdAt, hourAgo)));
    if (perIp >= MAX_PER_IP_PER_HOUR) {
      return { ok: false, error: "Příliš mnoho pokusů z této sítě. Zkuste to později." };
    }
  }

  const code = randomCode();
  const linkToken = randomToken(32);
  const [token] = await db
    .insert(loginTokens)
    .values({
      email,
      codeHash: codeHash(email, code),
      linkTokenHash: sha256(linkToken),
      expiresAt: new Date(now + CODE_TTL_MS),
      ip,
    })
    .returning({ id: loginTokens.id });

  const params = new URLSearchParams({ token: linkToken });
  if (next) params.set("next", next);
  const magicLink = `${appUrl()}/auth/magic?${params.toString()}`;

  if (emailProvider() === "console" && process.env.NODE_ENV !== "production") {
    devCodes().set(email, code);
  }

  try {
    await sendEmail(loginCodeEmail({ to: email, code, magicLink }));
  } catch (err) {
    console.error("Odeslání přihlašovacího e-mailu selhalo:", err);
    await db.delete(loginTokens).where(eq(loginTokens.id, token.id));
    return { ok: false, error: "E-mail se nepodařilo odeslat. Zkuste to za chvíli znovu." };
  }

  // Úklid starých tokenů (levné, běží zřídka).
  if (Math.random() < 0.05) {
    await db.delete(loginTokens).where(lt(loginTokens.createdAt, new Date(now - 7 * 86_400_000)));
  }

  return { ok: true, email };
}

function activeTokensWhere(email: string) {
  return and(
    eq(loginTokens.email, email),
    isNull(loginTokens.usedAt),
    gt(loginTokens.expiresAt, new Date()),
    lt(loginTokens.attempts, MAX_ATTEMPTS),
  );
}

async function consumeAndLogin(email: string): Promise<string> {
  await db
    .update(loginTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(loginTokens.email, email), isNull(loginTokens.usedAt)));

  const isAdmin = adminEmails().includes(email);
  const [user] = await db
    .insert(users)
    .values({ email, role: isAdmin ? "admin" : "student", lastLoginAt: new Date() })
    .onConflictDoUpdate({
      target: users.email,
      set: { lastLoginAt: new Date(), role: isAdmin ? "admin" : "student" },
    })
    .returning({ id: users.id });
  return user.id;
}

export async function verifyLoginCode(rawEmail: string, rawCode: string): Promise<LoginVerifyResult> {
  const email = normalizeEmail(rawEmail);
  const code = rawCode.replace(/\D/g, "");
  if (!isValidEmail(email) || code.length !== 6) {
    return { ok: false, error: "Zadejte 6místný kód z e-mailu." };
  }
  const tokens = await db
    .select({ id: loginTokens.id, codeHash: loginTokens.codeHash })
    .from(loginTokens)
    .where(activeTokensWhere(email));
  if (tokens.length === 0) {
    return { ok: false, error: "Kód vypršel nebo byl použit. Vyžádejte si nový." };
  }
  const expected = codeHash(email, code);
  const match = tokens.some((t) => safeEqualHex(t.codeHash, expected));
  if (!match) {
    await db
      .update(loginTokens)
      .set({ attempts: sql`${loginTokens.attempts} + 1` })
      .where(activeTokensWhere(email));
    return { ok: false, error: "Nesprávný kód. Zkontrolujte ho a zkuste znovu." };
  }
  return { ok: true, userId: await consumeAndLogin(email) };
}

export async function verifyMagicLink(rawToken: string): Promise<LoginVerifyResult & { email?: string }> {
  if (!rawToken || rawToken.length > 200) return { ok: false, error: "Neplatný odkaz." };
  const [token] = await db
    .select({ email: loginTokens.email })
    .from(loginTokens)
    .where(
      and(
        eq(loginTokens.linkTokenHash, sha256(rawToken)),
        isNull(loginTokens.usedAt),
        gt(loginTokens.expiresAt, new Date()),
        lt(loginTokens.attempts, MAX_ATTEMPTS),
      ),
    )
    .limit(1);
  if (!token) {
    return { ok: false, error: "Odkaz vypršel nebo už byl použit. Vyžádejte si nový kód." };
  }
  return { ok: true, userId: await consumeAndLogin(token.email), email: token.email };
}

