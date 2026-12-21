import "server-only";
import type { Transporter } from "nodemailer";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type EmailProvider = "resend" | "smtp" | "console";

export class EmailNotConfiguredError extends Error {
  constructor() {
    super(
      "Odesílání e-mailů není nastaveno. Nastavte SMTP_HOST nebo RESEND_API_KEY (viz README).",
    );
  }
}

export function emailProvider(): EmailProvider | null {
  const explicit = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (explicit === "resend" || explicit === "smtp" || explicit === "console") return explicit;
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.SMTP_HOST) return "smtp";
  if (process.env.NODE_ENV !== "production") return "console";
  return null;
}

function fromAddress(): string {
  const from = process.env.EMAIL_FROM?.trim();
  if (from) return from;
  if (emailProvider() === "resend") return "Zkoušky <onboarding@resend.dev>";
  return process.env.SMTP_USER?.trim() || "skusky@localhost";
}

function replyTo(): string | undefined {
  return process.env.EMAIL_REPLY_TO?.trim() || undefined;
}

// ---------- Resend (HTTP API, bez SDK) ----------

async function resendRequest(path: string, body: unknown): Promise<unknown> {
  const res = await fetch(`https://api.resend.com${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = "";
    try {
      const data = (await res.json()) as { message?: string; name?: string };
      detail = data.message || data.name || "";
    } catch {
      detail = await res.text().catch(() => "");
    }
    throw new Error(`Resend ${res.status}: ${detail || res.statusText}`);
  }
  return res.json().catch(() => ({}));
}

function resendPayload(message: EmailMessage) {
  const payload: Record<string, unknown> = {
    from: fromAddress(),
    to: [message.to],
    subject: message.subject,
    html: message.html,
    text: message.text,
  };
  const reply = replyTo();
  if (reply) payload.reply_to = reply;
  return payload;
}

// ---------- SMTP (např. Gmail s heslem aplikace) ----------

const globalForMail = globalThis as unknown as { __smtp?: Transporter };

async function smtpTransport(): Promise<Transporter> {
  if (!globalForMail.__smtp) {
    const nodemailer = await import("nodemailer");
    const port = Number(process.env.SMTP_PORT ?? 465);
    globalForMail.__smtp = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
        : undefined,
    });
  }
  return globalForMail.__smtp;
}

async function sendSmtp(message: EmailMessage) {
  const transport = await smtpTransport();
  await transport.sendMail({
    from: fromAddress(),
    to: message.to,
    replyTo: replyTo(),
    subject: message.subject,
    html: message.html,
    text: message.text,
  });
}

// ---------- Veřejné API ----------

/** Odešle jeden e-mail. Při chybě vyhodí výjimku. */
export async function sendEmail(message: EmailMessage): Promise<void> {
  const provider = emailProvider();
  if (!provider) throw new EmailNotConfiguredError();
  if (provider === "console") {
    console.info(
      `\n──────── E-MAIL (dev) ────────\nKomu: ${message.to}\nPředmět: ${message.subject}\n\n${message.text}\n──────────────────────────────\n`,
    );
    return;
  }
  if (provider === "resend") {
    await resendRequest("/emails", resendPayload(message));
    return;
  }
  await sendSmtp(message);
}

export interface BulkResult {
  to: string;
  ok: boolean;
  error?: string;
}

/**
 * Odešle více e-mailů. Resend: dávky po 100 (1 požadavek na dávku).
 * SMTP: postupně. `deadline` (ms timestamp) zastaví odesílání včas,
 * abychom nepřekročili časový limit serverless funkce – zbytek se pošle dalším kliknutím.
 */
export async function sendEmailsBulk(
  messages: EmailMessage[],
  deadline: number,
): Promise<BulkResult[]> {
  const provider = emailProvider();
  if (!provider) throw new EmailNotConfiguredError();
  const results: BulkResult[] = [];

  if (provider === "resend") {
    for (let i = 0; i < messages.length; i += 100) {
      if (Date.now() > deadline) break;
      const chunk = messages.slice(i, i + 100);
      try {
        await resendRequest("/emails/batch", chunk.map(resendPayload));
        results.push(...chunk.map((m) => ({ to: m.to, ok: true })));
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        results.push(...chunk.map((m) => ({ to: m.to, ok: false, error })));
      }
      // Resend free plán má limit ~2 požadavky/s.
      if (i + 100 < messages.length) await new Promise((r) => setTimeout(r, 600));
    }
    return results;
  }

  for (const message of messages) {
    if (Date.now() > deadline) break;
    try {
      await sendEmail(message);
      results.push({ to: message.to, ok: true });
    } catch (err) {
      results.push({ to: message.to, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return results;
}
