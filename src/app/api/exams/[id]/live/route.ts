import { getCurrentUser } from "@/lib/auth";
import { canViewExam, getActiveBooking, getExam, getSlotsWithCounts, slotLayoutKey } from "@/lib/exams";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

/** Živý stav zkoušky pro stránku zápisu (polling). */
export async function GET(_req: Request, ctx: RouteContext<"/api/exams/[id]/live">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const exam = await getExam(id);
  if (!exam || !(await canViewExam(exam, user))) {
    return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  }
  const [slots, mine] = await Promise.all([getSlotsWithCounts(exam.id), getActiveBooking(exam.id, user.id)]);
  return Response.json(
    {
      now: Date.now(),
      status: exam.status,
      opensAt: exam.registrationOpensAt?.getTime() ?? null,
      closesAt: exam.registrationClosesAt?.getTime() ?? null,
      allowSelfCancel: exam.allowSelfCancel,
      layoutKey: slotLayoutKey(slots),
      slots: slots.map((s) => [s.id, s.booked, s.capacity] as const),
      myBooking: mine ? { id: mine.id, slotId: mine.slotId } : null,
    },
    { headers: noStore },
  );
}
