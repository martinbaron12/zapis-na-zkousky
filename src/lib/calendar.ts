export interface CalendarEvent {
  uid: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  description?: string | null;
  location?: string | null;
  url?: string | null;
  /** Připomenutí X minut předem (jen v .ics). */
  alarmMinutesBefore?: number;
}

function toCalendarUtc(date: Date): string {
  // 2026-01-16T09:15:00.000Z → 20260116T091500Z
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Odkaz „Přidat do Google Kalendáře“. */
export function googleCalendarUrl(event: Omit<CalendarEvent, "uid" | "alarmMinutesBefore">): string {
  const details = [event.description, event.url].filter(Boolean).join("\n\n");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${toCalendarUtc(event.startsAt)}/${toCalendarUtc(event.endsAt)}`,
  });
  if (details) params.set("details", details);
  if (event.location) params.set("location", event.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/** Zalomení řádků na 75 oktetů podle RFC 5545 bez rozdělení UTF-8 znaků. */
function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (currentBytes + bytes > limit) {
      parts.push(current);
      current = "";
      currentBytes = 0;
      limit = 74; // pokračovací řádek začíná mezerou
    }
    current += char;
    currentBytes += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/** Vygeneruje obsah souboru .ics (iCalendar) s jednou událostí. */
export function buildIcs(event: CalendarEvent, productName = "Zapis na zkousky"): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${escapeIcsText(productName)}//SK`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${event.uid}`,
    `DTSTAMP:${toCalendarUtc(new Date())}`,
    `DTSTART:${toCalendarUtc(event.startsAt)}`,
    `DTEND:${toCalendarUtc(event.endsAt)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
  ];
  const description = [event.description, event.url].filter(Boolean).join("\n\n");
  if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
  if (event.location) lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  if (event.url) lines.push(`URL:${event.url}`);
  if (event.alarmMinutesBefore && event.alarmMinutesBefore > 0) {
    lines.push(
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(event.title)}`,
      `TRIGGER:-PT${Math.round(event.alarmMinutesBefore)}M`,
      "END:VALARM",
    );
  }
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
