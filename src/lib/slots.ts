import { isValidDateString, isValidTimeString, zonedToUtc } from "./time";

export interface SlotGeneratorInput {
  /** „yyyy-MM-dd“ */
  dateFrom: string;
  /** „yyyy-MM-dd“ (vrátane) */
  dateTo: string;
  /** ISO dny v týdnu: 1 = pondělí … 7 = neděle */
  weekdays: number[];
  /** „HH:mm“ – začátek prvního termínu */
  timeFrom: string;
  /** „HH:mm“ – nejpozdější konec termínu */
  timeTo: string;
  /** Délka jednoho termínu v minutách */
  durationMinutes: number;
  /** Přestávka mezi termíny v minutách */
  breakMinutes: number;
}

export interface GeneratedSlot {
  date: string;
  startsAt: Date;
  endsAt: Date;
}

export const SLOT_LIMITS = {
  maxDays: 366,
  maxSlots: 2000,
  minDuration: 1,
  maxDuration: 24 * 60,
  maxBreak: 24 * 60,
} as const;

export class SlotGeneratorError extends Error {}

function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function parseDateUtc(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Vygeneruje termíny podle zadání. Časy se interpretují v pásmu školy (správně i přes letní čas). */
export function generateSlots(input: SlotGeneratorInput): GeneratedSlot[] {
  const { dateFrom, dateTo, weekdays, timeFrom, timeTo, durationMinutes, breakMinutes } = input;

  if (!isValidDateString(dateFrom) || !isValidDateString(dateTo)) {
    throw new SlotGeneratorError("Zadejte platné datum od – do.");
  }
  if (!isValidTimeString(timeFrom) || !isValidTimeString(timeTo)) {
    throw new SlotGeneratorError("Zadejte platný čas od – do (HH:mm).");
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes < SLOT_LIMITS.minDuration || durationMinutes > SLOT_LIMITS.maxDuration) {
    throw new SlotGeneratorError("Délka termínu musí být celé číslo minut (1 – 1440).");
  }
  if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > SLOT_LIMITS.maxBreak) {
    throw new SlotGeneratorError("Přestávka musí být celé číslo minut (0 – 1440).");
  }
  const days = new Set(weekdays.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7));
  if (days.size === 0) throw new SlotGeneratorError("Vyberte alespoň jeden den v týdnu.");

  const start = parseDateUtc(dateFrom);
  const end = parseDateUtc(dateTo);
  if (end < start) throw new SlotGeneratorError("Datum „do“ musí být stejné nebo pozdější než „od“.");
  const dayCount = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (dayCount > SLOT_LIMITS.maxDays) throw new SlotGeneratorError("Rozsah může mít nejvýše 366 dní.");

  const fromMin = toMinutes(timeFrom);
  const toMin = toMinutes(timeTo);
  if (toMin <= fromMin) throw new SlotGeneratorError("Čas „do“ musí být později než čas „od“.");
  if (fromMin + durationMinutes > toMin) {
    throw new SlotGeneratorError("Do zadaného časového rozsahu se nevejde ani jeden termín.");
  }

  const result: GeneratedSlot[] = [];
  for (let i = 0; i < dayCount; i++) {
    const day = new Date(start.getTime() + i * 86_400_000);
    const isoWeekday = ((day.getUTCDay() + 6) % 7) + 1; // 1 = Po … 7 = Ne
    if (!days.has(isoWeekday)) continue;
    const date = formatDateUtc(day);
    for (let t = fromMin; t + durationMinutes <= toMin; t += durationMinutes + breakMinutes) {
      const startsAt = zonedToUtc(date, fromMinutes(t));
      const endsAt = zonedToUtc(date, fromMinutes(t + durationMinutes));
      if (endsAt <= startsAt) continue; // ochrana při přechodu na letní čas
      result.push({ date, startsAt, endsAt });
      if (result.length > SLOT_LIMITS.maxSlots) {
        throw new SlotGeneratorError(`Najednou lze vytvořit nejvýše ${SLOT_LIMITS.maxSlots} termínů.`);
      }
    }
  }
  return result;
}
