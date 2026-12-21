import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { bookings, examInvites, examSlots } from "@/db/schema";
import { getExam } from "./exams";

/** Zkouška pro admin stránky (deduplikováno v rámci požadavku). */
export const getAdminExam = cache(async (examId: string) => {
  const exam = await getExam(examId);
  if (!exam) notFound();
  return exam;
});

export const getExamCounts = cache(async (examId: string) => {
  const [[slots], [booked], [invited]] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int`, capacity: sql<number>`coalesce(sum(${examSlots.capacity}),0)::int` })
      .from(examSlots)
      .where(eq(examSlots.examId, examId)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(bookings)
      .where(and(eq(bookings.examId, examId), eq(bookings.status, "active"))),
    db.select({ n: sql<number>`count(*)::int` }).from(examInvites).where(eq(examInvites.examId, examId)),
  ]);
  return { slots: slots.n, capacity: slots.capacity, booked: booked.n, invited: invited.n };
});
