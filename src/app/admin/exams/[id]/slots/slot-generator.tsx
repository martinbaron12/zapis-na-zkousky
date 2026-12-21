"use client";

import { useActionState, useMemo, useState } from "react";
import { generateSlotsAction, type ActionState } from "@/actions/admin";
import { FormResult, SubmitButton } from "@/components/form-controls";
import { Input, Label, cx } from "@/components/ui";
import { generateSlots, SlotGeneratorError } from "@/lib/slots";
import { formatDateShort, formatTime } from "@/lib/time";

const WEEKDAYS = [
  [1, "Po"],
  [2, "Út"],
  [3, "St"],
  [4, "Čt"],
  [5, "Pá"],
  [6, "So"],
  [7, "Ne"],
] as const;

export function SlotGenerator({ examId, defaultDate }: { examId: string; defaultDate: string }) {
  const [state, action] = useActionState<ActionState, FormData>(generateSlotsAction, null);
  const [v, setV] = useState({
    dateFrom: defaultDate,
    dateTo: defaultDate,
    timeFrom: "08:00",
    timeTo: "12:00",
    duration: "15",
    brk: "0",
    capacity: "1",
    weekdays: [1, 2, 3, 4, 5] as number[],
  });
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setV((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "dateFrom" && (!prev.dateTo || prev.dateTo < value)) next.dateTo = value;
      return next;
    });
  };

  const preview = useMemo(() => {
    try {
      const slots = generateSlots({
        dateFrom: v.dateFrom,
        dateTo: v.dateTo || v.dateFrom,
        weekdays: v.weekdays,
        timeFrom: v.timeFrom,
        timeTo: v.timeTo,
        durationMinutes: Number(v.duration),
        breakMinutes: Number(v.brk || 0),
      });
      return { slots, error: null as string | null };
    } catch (err) {
      return { slots: [], error: err instanceof SlotGeneratorError ? err.message : "Zkontrolujte zadání." };
    }
  }, [v]);

  const days = new Set(preview.slots.map((s) => s.date)).size;
  const singleDay = v.dateFrom === v.dateTo;

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="examId" value={examId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="dateFrom">Datum od</Label>
          <Input id="dateFrom" name="dateFrom" type="date" required value={v.dateFrom} onChange={set("dateFrom")} />
        </div>
        <div>
          <Label htmlFor="dateTo">Datum do</Label>
          <Input id="dateTo" name="dateTo" type="date" required value={v.dateTo} min={v.dateFrom} onChange={set("dateTo")} />
        </div>
      </div>

      {!singleDay ? (
        <div>
          <span className="mb-1.5 block text-sm font-medium text-zinc-700">Dny v týdnu</span>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map(([num, label]) => {
              const checked = v.weekdays.includes(num);
              return (
                <label
                  key={num}
                  className={cx(
                    "flex h-9 w-11 cursor-pointer items-center justify-center rounded-lg text-sm font-semibold ring-1 ring-inset transition select-none",
                    checked ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-zinc-600 ring-zinc-300 hover:bg-zinc-50",
                  )}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={(e) =>
                      setV((prev) => ({
                        ...prev,
                        weekdays: e.target.checked ? [...prev.weekdays, num] : prev.weekdays.filter((d) => d !== num),
                      }))
                    }
                  />
                  {label}
                </label>
              );
            })}
          </div>
        </div>
      ) : null}
      {/* U jednoho dne posíláme všechny dny, aby se vybrané datum nikdy neodfiltrovalo. */}
      {(singleDay ? [1, 2, 3, 4, 5, 6, 7] : v.weekdays).map((d) => (
        <input key={d} type="hidden" name="weekdays" value={d} />
      ))}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="timeFrom">Čas od</Label>
          <Input id="timeFrom" name="timeFrom" type="time" required value={v.timeFrom} onChange={set("timeFrom")} />
        </div>
        <div>
          <Label htmlFor="timeTo">Čas do</Label>
          <Input id="timeTo" name="timeTo" type="time" required value={v.timeTo} onChange={set("timeTo")} />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <Label htmlFor="duration">Délka (min)</Label>
          <Input id="duration" name="duration" type="number" min={1} max={1440} required value={v.duration} onChange={set("duration")} />
        </div>
        <div>
          <Label htmlFor="break">Pauza (min)</Label>
          <Input id="break" name="break" type="number" min={0} max={1440} value={v.brk} onChange={set("brk")} />
        </div>
        <div>
          <Label htmlFor="capacity">Míst / termín</Label>
          <Input id="capacity" name="capacity" type="number" min={1} max={1000} required value={v.capacity} onChange={set("capacity")} />
        </div>
      </div>

      <div className="rounded-xl bg-zinc-50 p-4 text-sm ring-1 ring-inset ring-zinc-200">
        {preview.error ? (
          <p className="text-amber-700">{preview.error}</p>
        ) : preview.slots.length === 0 ? (
          <p className="text-amber-700">V rozsahu není žádný vybraný den.</p>
        ) : (
          <>
            <p className="font-medium text-zinc-800">
              {preview.slots.length} termínů{days > 1 ? ` ve ${days} dnech` : ""}, {preview.slots.length * Math.max(1, Number(v.capacity) || 1)} míst
            </p>
            <p className="mt-1 text-zinc-500 tabular">
              {formatDateShort(preview.slots[0].startsAt)}:{" "}
              {preview.slots
                .filter((s) => s.date === preview.slots[0].date)
                .slice(0, 8)
                .map((s) => formatTime(s.startsAt))
                .join(", ")}
              {preview.slots.filter((s) => s.date === preview.slots[0].date).length > 8 ? ", …" : ""}
            </p>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton disabled={Boolean(preview.error) || preview.slots.length === 0} pendingText="Vytvářím…">
          Přidat termíny
        </SubmitButton>
        <FormResult state={state} />
      </div>
    </form>
  );
}
