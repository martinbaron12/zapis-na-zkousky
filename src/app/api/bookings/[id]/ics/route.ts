import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings, examSlots, exams } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { buildIcs } from "@/lib/calendar";
import { appName, appUrl } from "@/lib/config";
import { isUuid } from "@/lib/ids";

export const dynamic = "force-dynamic";

/** .ics pro konkrétní termín studenta (vlastník nebo admin). */
export async function GET(req: Request, ctx: RouteContext<"/api/bookings/[id]/ics">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) {
    const next = new URL(req.url).pathname;
    return Response.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, req.url), 302);
  }
  if (!isUuid(id)) return new Response("Nenalezeno", { status: 404 });
  const [row] = await db
    .select({
      id: bookings.id,
      userId: bookings.userId,
      examId: exams.id,
      title: exams.title,
      location: exams.location,
      startsAt: examSlots.startsAt,
      endsAt: examSlots.endsAt,
    })
    .from(bookings)
    .innerJoin(exams, eq(exams.id, bookings.examId))
    .innerJoin(examSlots, eq(examSlots.id, bookings.slotId))
    .where(and(eq(bookings.id, id), eq(bookings.status, "active")))
    .limit(1);
  if (!row || (row.userId !== user.id && user.role !== "admin")) {
    return new Response("Nenalezeno", { status: 404 });
  }
  const ics = buildIcs(
    {
      uid: `booking-${row.id}@skusky`,
      title: row.title,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      location: row.location,
      description: `Termín zkoušky „${row.title}“.`,
      url: `${appUrl()}/e/${row.examId}`,
      alarmMinutesBefore: 60,
    },
    appName(),
  );
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="termin-zkousky.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
