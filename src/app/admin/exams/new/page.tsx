import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { ExamForm } from "../../exam-form";

export const metadata: Metadata = { title: "Nová zkouška" };

export default async function NewExamPage() {
  await requireAdmin();
  return (
    <div className="mx-auto max-w-xl">
      <Link href="/admin" className="text-sm text-zinc-500 hover:text-zinc-900">← Zkoušky</Link>
      <h1 className="mb-6 mt-3 text-2xl font-bold tracking-tight">Nová zkouška</h1>
      <ExamForm
        values={{
          title: "",
          description: "",
          location: "",
          access: "invited",
          status: "draft",
          opensAt: "",
          closesAt: "",
          allowSelfCancel: true,
          sendConfirmations: true,
          allowSwaps: true,
        }}
      />
    </div>
  );
}
