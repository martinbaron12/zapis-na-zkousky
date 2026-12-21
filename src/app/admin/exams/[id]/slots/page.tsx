import { deleteFreeSlotsAction, deleteSlotAction } from "@/actions/admin";
import { SubmitButton } from "@/components/form-controls";
import { Alert, Card, EmptyState } from "@/components/ui";
import { getAdminExam } from "@/lib/admin-data";
import { requireAdmin } from "@/lib/auth";
import { getSlotsWithCounts } from "@/lib/exams";
import { dayKey, formatDateLong, formatTime, todayKey } from "@/lib/time";
import { CapacityForm } from "./capacity-form";
import { SlotGenerator } from "./slot-generator";

export default async function AdminSlotsPage({ params, searchParams }: PageProps<"/admin/exams/[id]/slots">) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const exam = await getAdminExam(id);
  const slots = await getSlotsWithCounts(exam.id);
  const now = new Date();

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
  const lastDay = days.at(-1)?.key;

  return (
    <div className="grid gap-6 lg:grid-cols-[24rem_1fr]">
      <div className="space-y-4">
        {sp.created ? <Alert tone="green">Zkouška vytvořena. Přidejte termíny.</Alert> : null}
        <Card className="lg:sticky lg:top-6">
          <SlotGenerator examId={exam.id} defaultDate={lastDay ?? todayKey(now)} />
        </Card>
      </div>

      <div className="space-y-4">
        {days.length === 0 ? (
          <EmptyState title="Zatím žádné termíny" />
        ) : (
          <>
            <div className="flex justify-end">
              <form action={deleteFreeSlotsAction}>
                <input type="hidden" name="examId" value={exam.id} />
                <input type="hidden" name="day" value="all" />
                <SubmitButton variant="dangerGhost" size="sm" confirm="Smazat všechny volné termíny?">
                  Smazat všechny volné
                </SubmitButton>
              </form>
            </div>
            {days.map((day) => {
              const booked = day.slots.reduce((a, s) => a + s.booked, 0);
              const capacity = day.slots.reduce((a, s) => a + s.capacity, 0);
              return (
                <Card key={day.key} className="p-0 sm:p-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-5 py-3">
                    <div>
                      <h3 className="font-semibold first-letter:uppercase text-zinc-900">{day.label}</h3>
                      <p className="text-xs text-zinc-500 tabular">{day.slots.length} termínů · obsazeno {booked}/{capacity}</p>
                    </div>
                    <form action={deleteFreeSlotsAction}>
                      <input type="hidden" name="examId" value={exam.id} />
                      <input type="hidden" name="day" value={day.key} />
                      <SubmitButton variant="dangerGhost" size="sm" confirm={`Smazat volné termíny dne ${day.label}?`}>
                        Smazat volné
                      </SubmitButton>
                    </form>
                  </div>
                  <table className="w-full text-sm">
                    <thead className="sr-only">
                      <tr><th>Čas</th><th>Obsazenost</th><th>Kapacita</th><th>Akce</th></tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-50">
                      {day.slots.map((s) => (
                        <tr key={s.id} className={s.startsAt <= now ? "text-zinc-400" : ""}>
                          <td className="px-5 py-2 font-medium tabular">{formatTime(s.startsAt)}–{formatTime(s.endsAt)}</td>
                          <td className="px-2 py-2 tabular">
                            <span className={s.booked >= s.capacity ? "font-semibold text-emerald-700" : "text-zinc-600"}>
                              {s.booked}/{s.capacity}
                            </span>
                          </td>
                          <td className="px-2 py-2">
                            <CapacityForm examId={exam.id} slotId={s.id} capacity={s.capacity} min={s.booked} />
                          </td>
                          <td className="px-5 py-2 text-right">
                            {s.booked === 0 ? (
                              <form action={deleteSlotAction}>
                                <input type="hidden" name="examId" value={exam.id} />
                                <input type="hidden" name="slotId" value={s.id} />
                                <SubmitButton variant="ghost" size="sm" className="text-zinc-400" aria-label="Smazat termín">
                                  Smazat
                                </SubmitButton>
                              </form>
                            ) : (
                              <span className="text-xs text-zinc-400">obsazený</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
