import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

/** Časové pásmo školy – všechny časy se v něm zadávají i zobrazují. */
export const APP_TIMEZONE = process.env.NEXT_PUBLIC_APP_TIMEZONE || "Europe/Prague";

const LOCALE = "cs-CZ";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATETIME_LOCAL_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::\d{2})?$/;

function fmt(date: Date, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(LOCALE, { timeZone: APP_TIMEZONE, ...options }).format(date);
}

/** např. „pátek 16. ledna 2026“ */
export function formatDateLong(date: Date): string {
  return fmt(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** např. „pá 16. 1.“ */
export function formatDateShort(date: Date): string {
  return fmt(date, { weekday: "short", day: "numeric", month: "numeric" });
}

/** např. „10:15“ */
export function formatTime(date: Date): string {
  return formatInTimeZone(date, APP_TIMEZONE, "HH:mm");
}

/** např. „pátek 16. ledna 2026 v 10:15“ */
export function formatDateTime(date: Date): string {
  return `${formatDateLong(date)} v ${formatTime(date)}`;
}

/** např. „16. 1. 2026 10:15“ */
export function formatDateTimeCompact(date: Date): string {
  return formatInTimeZone(date, APP_TIMEZONE, "d. M. yyyy HH:mm");
}

/** S milisekundami – pro férové porovnání, kdo byl rychlejší. */
export function formatPrecise(date: Date): string {
  return formatInTimeZone(date, APP_TIMEZONE, "d. M. yyyy HH:mm:ss.SSS");
}

/** Klíč dne „yyyy-MM-dd“ v časovém pásmu školy. */
export function dayKey(date: Date): string {
  return formatInTimeZone(date, APP_TIMEZONE, "yyyy-MM-dd");
}

export function isValidDateString(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function isValidTimeString(value: string): boolean {
  return TIME_RE.test(value);
}

/** Převede místní datum + čas (v pásmu školy) na UTC Date. */
export function zonedToUtc(date: string, time: string): Date {
  if (!isValidDateString(date) || !isValidTimeString(time)) {
    throw new Error(`Neplatné datum/čas: ${date} ${time}`);
  }
  return fromZonedTime(`${date}T${time}:00`, APP_TIMEZONE);
}

/** Hodnota z <input type="datetime-local"> → UTC Date (null, pokud je prázdná). */
export function parseDateTimeLocal(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = DATETIME_LOCAL_RE.exec(value.trim());
  if (!m) throw new Error("Neplatný formát data a času.");
  return zonedToUtc(m[1], `${m[2]}:${m[3]}`);
}

/** UTC Date → hodnota pro <input type="datetime-local"> v pásmu školy. */
export function toDateTimeLocal(date: Date | null | undefined): string {
  if (!date) return "";
  return formatInTimeZone(date, APP_TIMEZONE, "yyyy-MM-dd'T'HH:mm");
}

/** Aktuální datum v pásmu školy, „yyyy-MM-dd“. */
export function todayKey(now: Date = new Date()): string {
  return dayKey(now);
}

/** Aktuální čas v ms (serverové komponenty se renderují jednou na požadavek). */
export function nowMs(): number {
  return Date.now();
}
