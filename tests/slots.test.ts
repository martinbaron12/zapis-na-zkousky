import { describe, expect, it } from "vitest";
import { generateSlots, SlotGeneratorError } from "@/lib/slots";
import { formatTime } from "@/lib/time";

const base = {
  dateFrom: "2026-01-12", // pondělí
  dateTo: "2026-01-12",
  weekdays: [1, 2, 3, 4, 5],
  timeFrom: "08:00",
  timeTo: "09:00",
  durationMinutes: 15,
  breakMinutes: 0,
};

describe("generateSlots", () => {
  it("vytvoří 15minutové termíny v pásmu Europe/Prague (zima = UTC+1)", () => {
    const slots = generateSlots(base);
    expect(slots).toHaveLength(4);
    expect(slots[0].startsAt.toISOString()).toBe("2026-01-12T07:00:00.000Z");
    expect(slots[3].endsAt.toISOString()).toBe("2026-01-12T08:00:00.000Z");
    expect(slots.map((s) => formatTime(s.startsAt))).toEqual(["08:00", "08:15", "08:30", "08:45"]);
  });

  it("v létě použije UTC+2", () => {
    const slots = generateSlots({ ...base, dateFrom: "2026-06-15", dateTo: "2026-06-15" });
    expect(slots[0].startsAt.toISOString()).toBe("2026-06-15T06:00:00.000Z");
  });

  it("zohlední pauzy a nevytvoří termín, který přesahuje konec", () => {
    const slots = generateSlots({ ...base, timeTo: "09:10", durationMinutes: 20, breakMinutes: 5 });
    // 08:00-08:20, 08:25-08:45, 08:50-09:10
    expect(slots.map((s) => formatTime(s.startsAt))).toEqual(["08:00", "08:25", "08:50"]);
  });

  it("filtruje dny v týdnu v rozsahu dat", () => {
    const slots = generateSlots({
      ...base,
      dateFrom: "2026-01-12",
      dateTo: "2026-01-18", // Po – Ne
      weekdays: [1, 3],
      timeTo: "08:15",
    });
    expect(slots.map((s) => s.date)).toEqual(["2026-01-12", "2026-01-14"]);
  });

  it("správně projde změnou času (29. 3. 2026)", () => {
    const slots = generateSlots({
      ...base,
      dateFrom: "2026-03-28",
      dateTo: "2026-03-30",
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      timeTo: "08:15",
    });
    expect(slots.map((s) => s.startsAt.toISOString())).toEqual([
      "2026-03-28T07:00:00.000Z",
      "2026-03-29T06:00:00.000Z",
      "2026-03-30T06:00:00.000Z",
    ]);
  });

  it("odmítne nesmyslné vstupy", () => {
    expect(() => generateSlots({ ...base, timeTo: "07:00" })).toThrow(SlotGeneratorError);
    expect(() => generateSlots({ ...base, dateTo: "2026-01-01" })).toThrow(SlotGeneratorError);
    expect(() => generateSlots({ ...base, weekdays: [] })).toThrow(SlotGeneratorError);
    expect(() => generateSlots({ ...base, durationMinutes: 0 })).toThrow(SlotGeneratorError);
    expect(() => generateSlots({ ...base, dateFrom: "2026-02-30" })).toThrow(SlotGeneratorError);
    expect(() => generateSlots({ ...base, durationMinutes: 90 })).toThrow(SlotGeneratorError);
  });

  it("omezí počet termínů", () => {
    expect(() =>
      generateSlots({ ...base, dateTo: "2026-12-31", weekdays: [1, 2, 3, 4, 5, 6, 7], timeFrom: "00:00", timeTo: "23:59", durationMinutes: 5 }),
    ).toThrow(/nejvýše/);
  });
});
