import { describe, expect, it } from "vitest";
import { buildIcs, googleCalendarUrl } from "@/lib/calendar";
import { parseEmailList } from "@/lib/emails-parse";
import { registrationState } from "@/lib/registration";
import { formatDateLong, parseDateTimeLocal, toDateTimeLocal } from "@/lib/time";

describe("parseEmailList", () => {
  it("vytáhne e-maily z různých formátů a odstraní duplicity", () => {
    const { valid, invalid } = parseEmailList(
      "Jan Novák <Jan.Novak@Skola.cz>, eva@skola.cz; eva@skola.cz\npetr@skola.cz\tspatne@\nmailto:x@y.cz.",
    );
    expect(valid).toEqual(["jan.novak@skola.cz", "eva@skola.cz", "petr@skola.cz", "x@y.cz"]);
    expect(invalid).toEqual(["spatne@"]);
  });
});

describe("registrationState", () => {
  const opens = new Date("2026-01-10T17:00:00Z");
  const closes = new Date("2026-01-11T17:00:00Z");
  const exam = { status: "published" as const, registrationOpensAt: opens, registrationClosesAt: closes };
  it("prochází stavy podle času", () => {
    expect(registrationState({ ...exam, registrationOpensAt: null }, opens)).toBe("unscheduled");
    expect(registrationState(exam, new Date(opens.getTime() - 1))).toBe("scheduled");
    expect(registrationState(exam, opens)).toBe("open");
    expect(registrationState(exam, new Date(closes.getTime() - 1))).toBe("open");
    expect(registrationState(exam, closes)).toBe("closed");
    expect(registrationState({ ...exam, registrationClosesAt: null }, new Date("2030-01-01"))).toBe("open");
    expect(registrationState({ ...exam, status: "archived" }, opens)).toBe("closed");
  });
});

describe("time", () => {
  it("datetime-local se interpretuje v pásmu školy", () => {
    const d = parseDateTimeLocal("2026-01-10T18:00")!;
    expect(d.toISOString()).toBe("2026-01-10T17:00:00.000Z");
    expect(toDateTimeLocal(d)).toBe("2026-01-10T18:00");
    expect(parseDateTimeLocal("")).toBeNull();
    expect(() => parseDateTimeLocal("10.1.2026 18:00")).toThrow();
  });
  it("formátuje česky", () => {
    expect(formatDateLong(new Date("2026-01-16T09:00:00Z"))).toBe("pátek 16. ledna 2026");
  });
});

describe("calendar", () => {
  const event = {
    uid: "abc@test",
    title: "Zkouška, matematika; ústní",
    startsAt: new Date("2026-01-16T09:15:00Z"),
    endsAt: new Date("2026-01-16T09:30:00Z"),
    description: "Řádek 1\nŘádek 2 " + "řščťžýáíéů".repeat(10),
    location: "Učebna 12",
    url: "https://example.com/e/1",
    alarmMinutesBefore: 10,
  };
  it("Google Calendar URL", () => {
    const url = new URL(googleCalendarUrl(event));
    expect(url.hostname).toBe("calendar.google.com");
    expect(url.searchParams.get("dates")).toBe("20260116T091500Z/20260116T093000Z");
    expect(url.searchParams.get("text")).toBe(event.title);
    expect(url.searchParams.get("location")).toBe("Učebna 12");
  });
  it("ICS je správně escapovaný a zalomený na 75 oktetů", () => {
    const ics = buildIcs(event);
    expect(ics).toContain("SUMMARY:Zkouška\\, matematika\\; ústní");
    expect(ics).toContain("DTSTART:20260116T091500Z");
    expect(ics).toContain("TRIGGER:-PT10M");
    expect(ics.endsWith("\r\n")).toBe(true);
    for (const line of ics.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    // po rozvinutí dostaneme původní text
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("Řádek 1\\nŘádek 2 " + "řščťžýáíéů".repeat(10));
  });
});
