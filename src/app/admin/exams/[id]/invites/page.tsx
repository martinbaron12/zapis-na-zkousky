import { and, eq, sql } from "drizzle-orm";
import { removeInviteAction, resendInviteAction } from "@/actions/admin";
import { SubmitButton } from "@/components/form-controls";
import { Alert, Badge, Card } from "@/components/ui";
import { db } from "@/db";
import { bookings, examInvites, users } from "@/db/schema";
import { getAdminExam } from "@/lib/admin-data";
import { requireAdmin } from "@/lib/auth";
import { emailProvider } from "@/lib/email/send";
import { formatDateTimeCompact } from "@/lib/time";
import { AddInvitesForm, SendInvitesButtons } from "./invite-forms";

// Odesílání většího množství e-mailů může chvíli trvat.
export const maxDuration = 60;

export default async function AdminInvitesPage({ params }: PageProps<"/admin/exams/[id]/invites">) {
  await requireAdmin();
  const { id } = await params;
  const exam = await getAdminExam(id);

  const invites = await db
    .select({
      id: examInvites.id,
      email: examInvites.email,
      emailSentAt: examInvites.emailSentAt,
      emailError: examInvites.emailError,
      userName: users.name,
      hasAccount: sql<boolean>`${users.id} is not null`,
      booked: sql<boolean>`${bookings.id} is not null`,
    })
    .from(examInvites)
    .leftJoin(users, eq(users.email, examInvites.email))
    .leftJoin(bookings, and(eq(bookings.userId, users.id), eq(bookings.examId, exam.id), eq(bookings.status, "active")))
    .where(eq(examInvites.examId, exam.id))
    .orderBy(examInvites.email);

  const provider = emailProvider();
  const published = exam.status === "published";
  const canSend = published && provider !== null;
  const unsent = invites.filter((i) => !i.emailSentAt).length;

  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
      <div>
        <AddInvitesForm examId={exam.id} canSend={canSend} />
      </div>

      <div className="space-y-4">
        {!published ? <Alert tone="amber">Pozvánky lze poslat až po zveřejnění zkoušky.</Alert> : null}
        {provider === "console" ? <Alert tone="amber">Vývojový režim: e-maily se jen vypisují do terminálu.</Alert> : null}
        {provider === null ? <Alert tone="red">Odesílání e-mailů není nastaveno.</Alert> : null}

        <SendInvitesButtons examId={exam.id} unsent={unsent} total={invites.length} disabled={!canSend} />

        {invites.length === 0 ? (
          <p className="text-sm text-zinc-500">Zatím nikdo.</p>
        ) : (
          <Card className="overflow-x-auto p-0 sm:p-0">
            <table className="w-full min-w-[34rem] text-sm">
              <tbody className="divide-y divide-zinc-100">
                {invites.map((i) => (
                  <tr key={i.id}>
                    <td className="px-4 py-2">
                      <div className="font-medium">{i.email}</div>
                      {i.userName ? <div className="text-xs text-zinc-500">{i.userName}</div> : null}
                    </td>
                    <td className="px-2 py-2">
                      {i.booked ? <Badge tone="green">Má termín</Badge> : i.hasAccount ? <Badge tone="blue">Má účet</Badge> : null}
                    </td>
                    <td className="px-2 py-2 text-xs">
                      {i.emailError ? (
                        <span className="text-red-600" title={i.emailError}>Chyba: {i.emailError.slice(0, 50)}</span>
                      ) : i.emailSentAt ? (
                        <span className="text-zinc-500 tabular">odesláno {formatDateTimeCompact(i.emailSentAt)}</span>
                      ) : (
                        <span className="text-amber-700">neodesláno</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right">
                      <div className="flex justify-end gap-1">
                        {canSend ? (
                          <form action={resendInviteAction}>
                            <input type="hidden" name="examId" value={exam.id} />
                            <input type="hidden" name="inviteId" value={i.id} />
                            <SubmitButton variant="ghost" size="sm">{i.emailSentAt ? "Znovu" : "Poslat"}</SubmitButton>
                          </form>
                        ) : null}
                        <form action={removeInviteAction}>
                          <input type="hidden" name="examId" value={exam.id} />
                          <input type="hidden" name="inviteId" value={i.id} />
                          <SubmitButton variant="dangerGhost" size="sm" confirm={`Odebrat ${i.email}?${i.booked ? " Jeho termín se zruší." : ""}`}>
                            Odebrat
                          </SubmitButton>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </div>
  );
}
