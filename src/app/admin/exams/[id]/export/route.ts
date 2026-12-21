import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings, examSlots, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getExam } from "@/lib/exams";
import { formatDateLong, formatPrecise, formatTime } from "@/lib/time";

export const dynamic = "force-dynamic";

function csvCell(value: string): string {
  // Ochrana proti „CSV injection“ v Excelu + escapování uvozovek.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Export rezervací do CSV (oddělovač „;“ a BOM – Excel s českým nastavením ho otevře správně). */
export async function GET(_req: Request, ctx: RouteContext<"/admin/exams/[id]/export">) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return new Response("Přístup odepřen", { status: 403 });
  const { id } = await ctx.params;
  const exam = await getExam(id);
  if (!exam) return new Response("Nenalezeno", { status: 404 });

  const rows = await db
    .select({
      startsAt: examSlots.startsAt,
      endsAt: examSlots.endsAt,
      name: users.name,
      email: users.email,
      createdAt: bookings.createdAt,
    })
    .from(examSlots)
    .leftJoin(bookings, and(eq(bookings.slotId, examSlots.id), eq(bookings.status, "active")))
    .leftJoin(users, eq(users.id, bookings.userId))
    .where(eq(examSlots.examId, exam.id))
    .orderBy(asc(examSlots.startsAt), asc(bookings.createdAt));

  const header = ["Datum", "Od", "Do", "Jméno", "E-mail", "Zapsán v"];
  const lines = [header.map(csvCell).join(";")];
  for (const r of rows) {
    lines.push(
      [
        formatDateLong(r.startsAt),
        formatTime(r.startsAt),
        formatTime(r.endsAt),
        r.name ?? "",
        r.email ?? "",
        r.createdAt ? formatPrecise(r.createdAt) : "",
      ]
        .map(csvCell)
        .join(";"),
    );
  }
  const filename = `zapsani-${exam.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "zkouska"}.csv`;
  return new Response("\uFEFF" + lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
