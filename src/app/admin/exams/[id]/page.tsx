import {
  closeRegistrationNowAction,
  deleteExamAction,
  duplicateExamAction,
  openRegistrationNowAction,
} from "@/actions/admin";
import { CopyButton, SubmitButton } from "@/components/form-controls";
import { Card, Stat } from "@/components/ui";
import { getAdminExam, getExamCounts } from "@/lib/admin-data";
import { requireAdmin } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { registrationState, registrationStateLabel } from "@/lib/registration";
import { toDateTimeLocal } from "@/lib/time";
import { ExamForm } from "../../exam-form";

export default async function AdminExamOverview({ params }: PageProps<"/admin/exams/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const exam = await getAdminExam(id);
  const counts = await getExamCounts(exam.id);
  const state = registrationState(exam, new Date());
  const link = `${appUrl()}/e/${exam.id}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-6">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold">{registrationStateLabel[state]}</p>
            {state !== "open" ? (
              <form action={openRegistrationNowAction}>
                <input type="hidden" name="examId" value={exam.id} />
                <SubmitButton variant="success" confirm="Otevřít zápis teď? (Zkouška se zároveň zveřejní.)">Otevřít teď</SubmitButton>
              </form>
            ) : (
              <form action={closeRegistrationNowAction}>
                <input type="hidden" name="examId" value={exam.id} />
                <SubmitButton variant="danger" confirm="Uzavřít zápis teď?">Uzavřít teď</SubmitButton>
              </form>
            )}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Termíny" value={counts.slots} />
            <Stat label="Obsazeno" value={`${counts.booked}/${counts.capacity}`} />
            <Stat label="Volno" value={Math.max(0, counts.capacity - counts.booked)} />
            <Stat label="Pozvaní" value={counts.invited} />
          </div>
        </Card>

        <Card>
          <ExamForm
            values={{
              id: exam.id,
              title: exam.title,
              description: exam.description ?? "",
              location: exam.location ?? "",
              access: exam.access,
              status: exam.status,
              opensAt: toDateTimeLocal(exam.registrationOpensAt),
              closesAt: toDateTimeLocal(exam.registrationClosesAt),
              allowSelfCancel: exam.allowSelfCancel,
              sendConfirmations: exam.sendConfirmations,
              allowSwaps: exam.allowSwaps,
            }}
          />
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <p className="text-sm font-medium">Odkaz pro studenty</p>
          <p className="mt-2 break-all rounded-md bg-zinc-50 px-2 py-1.5 font-mono text-xs text-zinc-600 ring-1 ring-inset ring-zinc-200">{link}</p>
          <div className="mt-2 flex gap-2">
            <CopyButton value={link} />
            <a href={`/e/${exam.id}`} className="inline-flex h-8 items-center px-3 text-sm text-zinc-600 hover:text-zinc-900">Náhled</a>
          </div>
        </Card>

        <div className="flex flex-col gap-2">
          <a
            href={`/admin/exams/${exam.id}/export`}
            className="inline-flex h-10 items-center justify-center rounded-lg text-sm font-semibold ring-1 ring-inset ring-zinc-300 hover:bg-zinc-50"
          >
            Export CSV
          </a>
          <form action={duplicateExamAction}>
            <input type="hidden" name="examId" value={exam.id} />
            <SubmitButton variant="secondary" className="w-full">Duplikovat</SubmitButton>
          </form>
          <form action={deleteExamAction}>
            <input type="hidden" name="examId" value={exam.id} />
            <SubmitButton variant="dangerGhost" className="w-full" confirm={`Smazat „${exam.title}“ včetně všech rezervací?`}>
              Smazat zkoušku
            </SubmitButton>
          </form>
        </div>
      </div>
    </div>
  );
}
