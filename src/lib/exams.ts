import "server-only";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, examInvites, examSlots, exams, type Exam } from "@/db/schema";
import type { CurrentUser } from "./auth";
import { isUuid } from "./ids";

export interface SlotWithCount {
  id: string;
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  booked: number;
}

export async function getExam(examId: string): Promise<Exam | null> {
  if (!isUuid(examId)) return null;
  const [exam] = await db.select().from(exams).where(eq(exams.id, examId)).limit(1);
  return exam ?? null;
}

export async function getSlotsWithCounts(examId: string): Promise<SlotWithCount[]> {
  const rows = await db
    .select({
      id: examSlots.id,
      startsAt: examSlots.startsAt,
      endsAt: examSlots.endsAt,
      capacity: examSlots.capacity,
      booked: sql<number>`count(${bookings.id})::int`,
    })
    .from(examSlots)
    .leftJoin(bookings, and(eq(bookings.slotId, examSlots.id), eq(bookings.status, "active")))
    .where(eq(examSlots.examId, examId))
    .groupBy(examSlots.id)
    .orderBy(asc(examSlots.startsAt));
  return rows;
}

export async function getActiveBooking(examId: string, userId: string) {
  const [row] = await db
    .select({
      id: bookings.id,
      slotId: bookings.slotId,
      createdAt: bookings.createdAt,
      startsAt: examSlots.startsAt,
      endsAt: examSlots.endsAt,
    })
    .from(bookings)
    .innerJoin(examSlots, eq(examSlots.id, bookings.slotId))
    .where(and(eq(bookings.examId, examId), eq(bookings.userId, userId), eq(bookings.status, "active")))
    .limit(1);
  return row ?? null;
}

export async function isInvited(examId: string, email: string): Promise<boolean> {
  const [row] = await db
    .select({ id: examInvites.id })
    .from(examInvites)
    .where(and(eq(examInvites.examId, examId), eq(examInvites.email, email)))
    .limit(1);
  return Boolean(row);
}

async function hasAnyBooking(examId: string, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.examId, examId), eq(bookings.userId, userId)))
    .limit(1);
  return Boolean(row);
}

/**
 * Může student zkoušku vidět? Admin vždy. Koncept (draft) nikdo jiný.
 * Archivovanou jen ten, kdo v ní měl rezervaci (historie).
 */
export async function canViewExam(exam: Exam, user: CurrentUser): Promise<boolean> {
  if (user.role === "admin") return true;
  if (exam.status === "draft") return false;
  if (exam.status === "archived") return hasAnyBooking(exam.id, user.id);
  if (exam.access === "public") return true;
  return (await isInvited(exam.id, user.email)) || (await hasAnyBooking(exam.id, user.id));
}

/** Může se student na zkoušku sám zapsat (kromě časového okna)? */
export async function canBookExam(exam: Exam, user: { id: string; email: string }): Promise<boolean> {
  if (exam.status !== "published") return false;
  if (exam.access === "public") return true;
  return isInvited(exam.id, user.email);
}

export interface DashboardExam {
  id: string;
  title: string;
  location: string | null;
  status: Exam["status"];
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
}

export interface DashboardBooking {
  id: string;
  examId: string;
  examTitle: string;
  location: string | null;
  status: "active" | "cancelled";
  cancelledBy: "student" | "admin" | "moved" | null;
  createdAt: Date;
  startsAt: Date;
  endsAt: Date;
}

/** Data pro nástěnku studenta. */
export async function getStudentDashboard(user: CurrentUser) {
  const myBookings: DashboardBooking[] = await db
    .select({
      id: bookings.id,
      examId: bookings.examId,
      examTitle: exams.title,
      location: exams.location,
      status: bookings.status,
      cancelledBy: bookings.cancelledBy,
      createdAt: bookings.createdAt,
      startsAt: examSlots.startsAt,
      endsAt: examSlots.endsAt,
    })
    .from(bookings)
    .innerJoin(exams, eq(exams.id, bookings.examId))
    .innerJoin(examSlots, eq(examSlots.id, bookings.slotId))
    .where(eq(bookings.userId, user.id))
    .orderBy(desc(examSlots.startsAt));

  const invitedIds = db
    .select({ id: examInvites.examId })
    .from(examInvites)
    .where(eq(examInvites.email, user.email));

  const available: DashboardExam[] = await db
    .select({
      id: exams.id,
      title: exams.title,
      location: exams.location,
      status: exams.status,
      registrationOpensAt: exams.registrationOpensAt,
      registrationClosesAt: exams.registrationClosesAt,
    })
    .from(exams)
    .where(
      and(
        eq(exams.status, "published"),
        or(eq(exams.access, "public"), inArray(exams.id, invitedIds)),
      ),
    )
    .orderBy(asc(sql`coalesce(${exams.registrationOpensAt}, 'infinity'::timestamptz)`), asc(exams.title));

  return { myBookings, available };
}

/** Krátký otisk rozložení termínů – klient podle něj pozná, že se termíny změnily. */
export function slotLayoutKey(slots: { id: string; startsAt: Date; endsAt: Date }[]): string {
  let h = 0x811c9dc5;
  for (const s of slots) {
    const str = `${s.id}|${s.startsAt.getTime()}|${s.endsAt.getTime()};`;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return `${slots.length}-${h.toString(36)}`;
}
