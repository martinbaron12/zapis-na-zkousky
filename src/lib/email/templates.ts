import "server-only";
import { appName, appUrl } from "../config";
import { googleCalendarUrl } from "../calendar";
import { formatDateLong, formatDateTime, formatTime } from "../time";
import type { EmailMessage } from "./send";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function nl2br(value: string): string {
  return esc(value).replace(/\r?\n/g, "<br>");
}

function button(href: string, label: string, variant: "primary" | "secondary" = "primary") {
  const style = variant === "primary" ? "background:#18181b;color:#ffffff;" : "background:#f4f4f5;color:#18181b;";
  return `<a href="${esc(href)}" style="${style}display:inline-block;padding:11px 18px;border-radius:8px;font-weight:600;font-size:14px;text-decoration:none;margin:4px 8px 4px 0;">${esc(label)}</a>`;
}

function layout(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#fafafa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;padding:28px;">
<tr><td>
<p style="margin:0 0 20px;font-size:13px;color:#71717a;">${esc(appName())}</p>
${body}
</td></tr></table>
</td></tr></table></body></html>`;
}

function infoRow(label: string, value: string) {
  return `<tr><td style="padding:4px 12px 4px 0;color:#71717a;font-size:14px;vertical-align:top;white-space:nowrap;">${esc(label)}</td><td style="padding:4px 0;font-size:14px;font-weight:600;">${esc(value)}</td></tr>`;
}

// ---------------------------------------------------------------------------

export function loginCodeEmail(params: { to: string; code: string; magicLink: string }): EmailMessage {
  const { to, code, magicLink } = params;
  const subject = `${code} – přihlašovací kód`;
  const html = layout(
    subject,
    `<p style="font-size:15px;margin:0 0 12px;">Váš přihlašovací kód:</p>
<p style="font-size:34px;font-weight:700;letter-spacing:.3em;margin:0 0 20px;font-family:ui-monospace,Menlo,monospace;">${esc(code)}</p>
<p style="margin:0 0 20px;">${button(magicLink, "Přihlásit se")}</p>
<p style="font-size:13px;color:#71717a;margin:0;">Platí 15 minut. Pokud jste o přihlášení nežádali, e-mail ignorujte.</p>`,
  );
  const text = `Přihlašovací kód: ${code}\n\nNebo se přihlaste odkazem: ${magicLink}\n\nPlatí 15 minut.`;
  return { to, subject, html, text };
}

export interface InviteEmailExam {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
}

export function examInviteEmail(params: { to: string; exam: InviteEmailExam }): EmailMessage {
  const { to, exam } = params;
  const base = appUrl();
  const examUrl = `${base}/e/${exam.id}`;
  const loginUrl = `${base}/login?${new URLSearchParams({ email: to, next: `/e/${exam.id}` })}`;
  const opens = exam.registrationOpensAt;

  const rows = [
    infoRow("Zápis od", opens ? formatDateTime(opens) : "bude upřesněno"),
    exam.registrationClosesAt ? infoRow("Zápis do", formatDateTime(exam.registrationClosesAt)) : "",
    exam.location ? infoRow("Místo", exam.location) : "",
  ].join("");

  let calendarHtml = "";
  let calendarText = "";
  if (opens) {
    const gcal = googleCalendarUrl({
      title: `Otevření zápisu: ${exam.title}`,
      startsAt: opens,
      endsAt: new Date(opens.getTime() + 15 * 60_000),
      description: `Zápis na zkoušku „${exam.title}“ se otevírá v ${formatTime(opens)}.`,
      url: examUrl,
    });
    const ics = `${base}/api/exams/${exam.id}/opening.ics`;
    calendarHtml = `<p style="margin:8px 0 0;">${button(gcal, "Přidat do Google Kalendáře", "secondary")}</p>
<p style="font-size:13px;margin:8px 0 0;"><a href="${esc(ics)}" style="color:#52525b;">Stáhnout .ics</a></p>`;
    calendarText = `\nPřidat do Google Kalendáře: ${gcal}\n.ics: ${ics}\n`;
  }

  const subject = `Zápis na zkoušku: ${exam.title}`;
  const html = layout(
    subject,
    `<h1 style="font-size:20px;margin:0 0 12px;">${esc(exam.title)}</h1>
${exam.description ? `<p style="font-size:14px;line-height:1.6;margin:0 0 16px;color:#3f3f46;">${nl2br(exam.description)}</p>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">${rows}</table>
<p style="margin:0;">${button(loginUrl, "Otevřít zkoušku")}</p>
${calendarHtml}`,
  );
  const text = `${exam.title}\n\n${exam.description ? exam.description + "\n\n" : ""}Zápis od: ${opens ? formatDateTime(opens) : "bude upřesněno"}\n${exam.registrationClosesAt ? `Zápis do: ${formatDateTime(exam.registrationClosesAt)}\n` : ""}${exam.location ? `Místo: ${exam.location}\n` : ""}\nOtevřít zkoušku: ${loginUrl}\n${calendarText}`;
  return { to, subject, html, text };
}

export interface BookingEmailData {
  bookingId: string;
  examId: string;
  examTitle: string;
  location: string | null;
  startsAt: Date;
  endsAt: Date;
}

export function bookingConfirmationEmail(params: { to: string; booking: BookingEmailData; moved?: boolean }): EmailMessage {
  const { to, booking, moved } = params;
  const base = appUrl();
  const examUrl = `${base}/e/${booking.examId}`;
  const when = `${formatDateLong(booking.startsAt)}, ${formatTime(booking.startsAt)}–${formatTime(booking.endsAt)}`;
  const gcal = googleCalendarUrl({
    title: booking.examTitle,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    location: booking.location,
    url: examUrl,
  });
  const subject = `${moved ? "Změna termínu" : "Potvrzení termínu"}: ${booking.examTitle}, ${formatTime(booking.startsAt)}`;
  const html = layout(
    subject,
    `<h1 style="font-size:20px;margin:0 0 12px;">${moved ? "Termín změněn" : "Jste zapsáni"}</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
${infoRow("Zkouška", booking.examTitle)}
${infoRow("Termín", when)}
${booking.location ? infoRow("Místo", booking.location) : ""}
</table>
<p style="margin:0;">${button(gcal, "Přidat do Google Kalendáře")}${button(examUrl, "Zobrazit", "secondary")}</p>`,
  );
  const text = `${moved ? "Termín změněn." : "Jste zapsáni."}\n\nZkouška: ${booking.examTitle}\nTermín: ${when}\n${booking.location ? `Místo: ${booking.location}\n` : ""}\nPřidat do Google Kalendáře: ${gcal}\n${examUrl}\n`;
  return { to, subject, html, text };
}

export function bookingCancelledByAdminEmail(params: { to: string; booking: Omit<BookingEmailData, "bookingId"> }): EmailMessage {
  const { to, booking } = params;
  const examUrl = `${appUrl()}/e/${booking.examId}`;
  const when = `${formatDateLong(booking.startsAt)}, ${formatTime(booking.startsAt)}–${formatTime(booking.endsAt)}`;
  const subject = `Termín zrušen: ${booking.examTitle}`;
  const html = layout(
    subject,
    `<h1 style="font-size:20px;margin:0 0 12px;">Termín byl zrušen</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
${infoRow("Zkouška", booking.examTitle)}
${infoRow("Termín", when)}
</table>
<p style="margin:0;">${button(examUrl, "Zobrazit zkoušku")}</p>`,
  );
  const text = `Váš termín byl zrušen vyučujícím.\n\nZkouška: ${booking.examTitle}\nTermín: ${when}\n\n${examUrl}\n`;
  return { to, subject, html, text };
}

export function swapOfferEmail(params: {
  to: string;
  examId: string;
  examTitle: string;
  offeredLabel: string;
  yourLabel: string;
}): EmailMessage {
  const { to, examId, examTitle, offeredLabel, yourLabel } = params;
  const url = `${appUrl()}/e/${examId}`;
  const subject = `Nabídka výměny termínu: ${examTitle}`;
  const html = layout(
    subject,
    `<h1 style="font-size:20px;margin:0 0 12px;">Nabídka výměny termínu</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
${infoRow("Zkouška", examTitle)}
${infoRow("Váš termín", yourLabel)}
${infoRow("Nabízený termín", offeredLabel)}
</table>
<p style="margin:0;">${button(url, "Zobrazit nabídku")}</p>
<p style="font-size:13px;color:#71717a;margin:16px 0 0;">Výměna proběhne, až ji potvrdíte. Pokud nechcete, nic nedělejte.</p>`,
  );
  const text = `Nabídka výměny termínu – ${examTitle}\n\nVáš termín: ${yourLabel}\nNabízený termín: ${offeredLabel}\n\nPotvrdit: ${url}\n`;
  return { to, subject, html, text };
}

export function swapDoneEmail(params: {
  to: string;
  booking: BookingEmailData;
  previousLabel: string;
}): EmailMessage {
  const { to, booking, previousLabel } = params;
  const base = appUrl();
  const examUrl = `${base}/e/${booking.examId}`;
  const when = `${formatDateLong(booking.startsAt)}, ${formatTime(booking.startsAt)}–${formatTime(booking.endsAt)}`;
  const gcal = googleCalendarUrl({
    title: booking.examTitle,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    location: booking.location,
    url: examUrl,
  });
  const subject = `Termín vyměněn: ${booking.examTitle}, ${formatTime(booking.startsAt)}`;
  const html = layout(
    subject,
    `<h1 style="font-size:20px;margin:0 0 12px;">Termín byl vyměněn</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
${infoRow("Zkouška", booking.examTitle)}
${infoRow("Nový termín", when)}
${infoRow("Původní", previousLabel)}
${booking.location ? infoRow("Místo", booking.location) : ""}
</table>
<p style="margin:0;">${button(gcal, "Přidat do Google Kalendáře")}${button(examUrl, "Zobrazit", "secondary")}</p>`,
  );
  const text = `Termín byl vyměněn.\n\nZkouška: ${booking.examTitle}\nNový termín: ${when}\nPůvodní: ${previousLabel}\n\nPřidat do Google Kalendáře: ${gcal}\n${examUrl}\n`;
  return { to, subject, html, text };
}
