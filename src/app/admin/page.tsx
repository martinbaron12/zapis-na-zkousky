import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { RegistrationBadge } from "@/components/registration-badge";
import { Alert, Badge, ButtonLink, Card } from "@/components/ui";
import { db } from "@/db";
import { bookings, examInvites, examSlots, exams } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { emailProvider } from "@/lib/email/send";

export const metadata: Metadata = { title: "Administrace" };

export default async function AdminPage() {
  await requireAdmin();
  const slotStats = db
    .select({
      examId: examSlots.examId,
      slots: sql<number>`count(*)::int`.as("slots"),
      capacity: sql<number>`coalesce(sum(${examSlots.capacity}), 0)::int`.as("capacity"),
    })
    .from(examSlots)
    .groupBy(examSlots.examId)
    .as("slot_stats");
  const bookingStats = db
    .select({ examId: bookings.examId, booked: sql<number>`count(*)::int`.as("booked") })
    .from(bookings)
    .where(eq(bookings.status, "active"))
    .groupBy(bookings.examId)
    .as("booking_stats");
  const inviteStats = db
    .select({ examId: examInvites.examId, invited: sql<number>`count(*)::int`.as("invited") })
    .from(examInvites)
    .groupBy(examInvites.examId)
    .as("invite_stats");

  const rows = await db
    .select({
      id: exams.id,
      title: exams.title,
      status: exams.status,
      registrationOpensAt: exams.registrationOpensAt,
      registrationClosesAt: exams.registrationClosesAt,
      slots: sql<number>`coalesce(${slotStats.slots}, 0)`,
      capacity: sql<number>`coalesce(${slotStats.capacity}, 0)`,
      booked: sql<number>`coalesce(${bookingStats.booked}, 0)`,
      invited: sql<number>`coalesce(${inviteStats.invited}, 0)`,
    })
    .from(exams)
    .leftJoin(slotStats, eq(slotStats.examId, exams.id))
    .leftJoin(bookingStats, eq(bookingStats.examId, exams.id))
    .leftJoin(inviteStats, eq(inviteStats.examId, exams.id))
    .orderBy(sql`case ${exams.status} when 'archived' then 1 else 0 end`, desc(exams.createdAt));

  const provider = emailProvider();
  const now = new Date();

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Zkoušky</h1>
        <div className="flex gap-2">
          <ButtonLink href="/admin/users" variant="ghost">Uživatelé</ButtonLink>
          <ButtonLink href="/admin/settings" variant="ghost">Nastavení</ButtonLink>
          <ButtonLink href="/admin/exams/new">Nová zkouška</ButtonLink>
        </div>
      </div>
      {provider === "console" ? (
        <Alert tone="amber" className="mb-6">Vývojový režim: e-maily se jen vypisují do terminálu.</Alert>
      ) : provider === null ? (
        <Alert tone="red" className="mb-6">Odesílání e-mailů není nastaveno (SMTP_* nebo RESEND_API_KEY).</Alert>
      ) : null}
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">Zatím žádné zkoušky.</p>
      ) : (
        <div className="grid gap-2">
          {rows.map((e) => (
            <Link key={e.id} href={`/admin/exams/${e.id}`}>
              <Card className={`flex flex-col gap-2 p-4 transition hover:ring-zinc-300 sm:flex-row sm:items-center sm:justify-between sm:p-4 ${e.status === "archived" ? "opacity-60" : ""}`}>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate font-semibold">{e.title}</span>
                  {e.status === "archived" ? <Badge>Archiv</Badge> : <RegistrationBadge exam={e} now={now} />}
                </div>
                <div className="flex gap-4 text-sm text-zinc-500 tabular">
                  <span><strong className="text-zinc-900">{e.booked}</strong>/{e.capacity} míst</span>
                  <span><strong className="text-zinc-900">{e.slots}</strong> termínů</span>
                  <span><strong className="text-zinc-900">{e.invited}</strong> pozvaných</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
