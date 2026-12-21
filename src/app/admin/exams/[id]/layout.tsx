import Link from "next/link";
import { RegistrationBadge } from "@/components/registration-badge";
import { Badge } from "@/components/ui";
import { getAdminExam, getExamCounts } from "@/lib/admin-data";
import { requireAdmin } from "@/lib/auth";
import { ExamTabs } from "./tabs";

export default async function AdminExamLayout({ children, params }: LayoutProps<"/admin/exams/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const exam = await getAdminExam(id);
  const counts = await getExamCounts(exam.id);
  return (
    <div>
      <Link href="/admin" className="text-sm text-zinc-500 hover:text-zinc-900">← Zkoušky</Link>
      <div className="mb-4 mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{exam.title}</h1>
        {exam.status === "archived" ? <Badge>Archiv</Badge> : <RegistrationBadge exam={exam} />}
      </div>
      <ExamTabs examId={exam.id} counts={counts} />
      <div className="pt-6">{children}</div>
    </div>
  );
}
