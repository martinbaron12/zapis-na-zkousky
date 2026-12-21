import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { adminCancelBookingAction } from "@/actions/admin";
import { AutoRefresh } from "@/components/auto-refresh";
import { SubmitButton } from "@/components/form-controls";
import { Badge, Card, CardTitle, EmptyState } from "@/components/ui";
import { db } from "@/db";
import { bookings, examInvites, examSlots, users } from "@/db/schema";
import { getAdminExam } from "@/lib/admin-data";
import { requireAdmin } from "@/lib/auth";
import { getSlotsWithCounts } from "@/lib/exams";
import { registrationState } from "@/lib/registration";
import { getAcceptedSwaps } from "@/lib/swaps";
import { dayKey, formatDateLong, formatDateShort, formatDateTimeCompact, formatPrecise, formatTime } from "@/lib/time";
import { AssignForm } from "./assign-form";

export default async function AdminBookingsPage({ params }: PageProps<"/admin/exams/[id]/bookings">) {
  await requireAdmin();
  const { id } = await params;
  const exam = await getAdminExam(id);
  const now = new Date();
  const state = registrationState(exam, now);

  const [slots, active, cancelled, notBooked, swaps] = await Promise.all([
    getSlotsWithCounts(exam.id),
    db
      .select({
        id: bookings.id,
        slotId: bookings.slotId,
        createdAt: bookings.createdAt,
        email: users.email,
        name: users.name,
      })
      .from(bookings)
      .innerJoin(users, eq(users.id, bookings.userId))
      .where(and(eq(bookings.examId, exam.id), eq(bookings.status, "active")))
      .orderBy(bookings.createdAt),
    db
      .select({
        id: bookings.id,
        cancelledAt: bookings.cancelledAt,
        cancelledBy: bookings.cancelledBy,
        email: users.email,
        name: users.name,
        startsAt: examSlots.startsAt,
      })
      .from(bookings)
      .innerJoin(users, eq(users.id, bookings.userId))
      .innerJoin(examSlots, eq(examSlots.id, bookings.slotId))
      .where(and(eq(bookings.examId, exam.id), eq(bookings.status, "cancelled")))
      .orderBy(desc(bookings.cancelledAt))
      .limit(100),
    db
      .select({ email: examInvites.email, name: users.name })
      .from(examInvites)
      .leftJoin(users, eq(users.email, examInvites.email))
      .leftJoin(
        bookings,
        and(eq(bookings.userId, users.id), eq(bookings.examId, exam.id), eq(bookings.status, "active")),
      )
      .where(and(eq(examInvites.examId, exam.id), isNull(bookings.id)))
      .orderBy(sql`${examInvites.email}`),
    getAcceptedSwaps(exam.id),
  ]);
  const slotTime = new Map(slots.map((s) => [s.id, `${formatDateShort(s.startsAt)} ${formatTime(s.startsAt)}`]));

  const bySlot = new Map<string, typeof active>();
  for (const b of active) {
    const list = bySlot.get(b.slotId) ?? [];
    list.push(b);
    bySlot.set(b.slotId, list);
  }
  const rank = new Map(active.map((b, i) => [b.id, i + 1]));

  const days: { key: string; label: string; slots: typeof slots }[] = [];
  for (const s of slots) {
    const key = dayKey(s.startsAt);
    let day = days.at(-1);
    if (!day || day.key !== key) {
      day = { key, label: formatDateLong(s.startsAt), slots: [] };
      days.push(day);
    }
    day.slots.push(s);
  }

  const freeOptions = slots
    .filter((s) => s.booked < s.capacity)
    .map((s) => ({
      id: s.id,
      label: `${formatDateShort(s.startsAt)} ${formatTime(s.startsAt)}–${formatTime(s.endsAt)}${s.capacity > 1 ? ` (volno ${s.capacity - s.booked})` : ""}`,
    }));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <AutoRefresh enabled={state === "open" || state === "scheduled"} intervalMs={state === "open" ? 4000 : 15000} />
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-zinc-600">
            Zapsáno <strong className="tabular">{active.length}</strong>
            {state === "open" ? <span className="ml-2 text-emerald-700">● živě</span> : null}
          </p>
          <a href={`/admin/exams/${exam.id}/export`} className="text-sm font-medium text-zinc-700 hover:underline">
            Export CSV
          </a>
        </div>
        {days.length === 0 ? (
          <EmptyState title="Žádné termíny" />
        ) : (
          days.map((day) => (
            <Card key={day.key} className="p-0 sm:p-0">
              <h3 className="border-b border-zinc-100 px-5 py-3 font-semibold first-letter:uppercase">{day.label}</h3>
              <ul className="divide-y divide-zinc-50">
                {day.slots.map((s) => {
                  const list = bySlot.get(s.id) ?? [];
                  return (
                    <li key={s.id} className="flex flex-col gap-1 px-5 py-2.5 sm:flex-row sm:items-start sm:gap-4">
                      <div className="w-28 shrink-0 pt-0.5 text-sm font-medium tabular text-zinc-800">
                        {formatTime(s.startsAt)}–{formatTime(s.endsAt)}
                        {s.capacity > 1 ? <span className="block text-xs font-normal text-zinc-500">{s.booked}/{s.capacity}</span> : null}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        {list.length === 0 ? (
                          <span className="text-sm text-zinc-400">volno</span>
                        ) : (
                          list.map((b) => (
                            <div key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="text-sm font-medium text-zinc-900">{b.name || b.email}</span>
                              {b.name ? <span className="text-xs text-zinc-500">{b.email}</span> : null}
                              <span className="text-xs text-zinc-400 tabular" title="Čas zápisu (s milisekundami)">
                                #{rank.get(b.id)} · {formatPrecise(b.createdAt)}
                              </span>
                              <form action={adminCancelBookingAction} className="ml-auto flex items-center gap-2">
                                <input type="hidden" name="examId" value={exam.id} />
                                <input type="hidden" name="bookingId" value={b.id} />
                                <input type="hidden" name="notify" value="on" />
                                <SubmitButton
                                  variant="dangerGhost"
                                  size="sm"
                                  confirm={`Zrušit termín: ${b.name || b.email}? Student dostane e-mail.`}
                                >
                                  Zrušit
                                </SubmitButton>
                              </form>
                            </div>
                          ))
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))
        )}

        {swaps.length > 0 ? (
          <details className="rounded-xl bg-white p-5 ring-1 ring-zinc-200">
            <summary className="cursor-pointer text-sm font-medium text-zinc-700">Výměny na burze ({swaps.length})</summary>
            <ul className="mt-3 divide-y divide-zinc-50 text-sm">
              {swaps.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center gap-x-3 py-2">
                  <span><strong>{w.offerer}</strong> {slotTime.get(w.fromSlotId)} ⇄ <strong>{w.acceptor ?? "?"}</strong> {w.toSlotId ? slotTime.get(w.toSlotId) : ""}</span>
                  {w.acceptedAt ? <span className="text-xs text-zinc-400 tabular">{formatDateTimeCompact(w.acceptedAt)}</span> : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {cancelled.length > 0 ? (
          <details className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-zinc-200">
            <summary className="cursor-pointer text-sm font-medium text-zinc-700">Zrušené a přesunuté ({cancelled.length})</summary>
            <ul className="mt-3 divide-y divide-zinc-50 text-sm">
              {cancelled.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 py-2">
                  <span className="font-medium">{c.name || c.email}</span>
                  <span className="text-zinc-500 tabular">termín {formatDateTimeCompact(c.startsAt)}</span>
                  <Badge tone={c.cancelledBy === "moved" ? "blue" : c.cancelledBy === "admin" ? "red" : "amber"}>
                    {c.cancelledBy === "moved" ? "přesun" : c.cancelledBy === "admin" ? "zrušil admin" : "zrušil student"}
                  </Badge>
                  {c.cancelledAt ? <span className="text-xs text-zinc-400 tabular">{formatDateTimeCompact(c.cancelledAt)}</span> : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      <div className="space-y-6">
        <Card>
          <CardTitle className="mb-3 text-base">Zapsat ručně</CardTitle>
          {freeOptions.length ? <AssignForm examId={exam.id} options={freeOptions} /> : <p className="text-sm text-zinc-500">Žádný volný termín.</p>}
        </Card>
        {exam.access === "invited" ? (
          <Card>
            <CardTitle className="text-base">Pozvaní bez termínu ({notBooked.length})</CardTitle>
            {notBooked.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">Všichni mají termín.</p>
            ) : (
              <ul className="mt-3 max-h-96 space-y-1 overflow-auto text-sm">
                {notBooked.map((n) => (
                  <li key={n.email} className="truncate text-zinc-700" title={n.email}>
                    {n.name ? <><span className="font-medium">{n.name}</span> <span className="text-zinc-400">{n.email}</span></> : n.email}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}
      </div>
    </div>
  );
}
