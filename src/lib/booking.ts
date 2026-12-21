import "server-only";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings, examInvites, examSlots, exams, users } from "@/db/schema";
import { isUniqueViolation } from "./db-errors";
import { isUuid } from "./ids";
import { registrationState } from "./registration";

export type BookingErrorCode =
  | "not_found"
  | "forbidden"
  | "not_open"
  | "closed"
  | "slot_full"
  | "slot_past"
  | "already_booked"
  | "cancel_not_allowed"
  | "no_booking"
  | "conflict";

export type BookResult =
  | {
      ok: true;
      bookingId: string;
      slotId: string;
      /** true = student už na tomto termínu byl zapsán (nic se nezměnilo) */
      unchanged: boolean;
      /** true = přesun z jiného termínu */
      moved: boolean;
    }
  | { ok: false; code: BookingErrorCode; message: string };

export type CancelResult = { ok: true } | { ok: false; code: BookingErrorCode; message: string };

const messages: Record<BookingErrorCode, string> = {
  not_found: "Zkouška nebo termín neexistuje.",
  forbidden: "Na tuto zkoušku nemáte pozvánku.",
  not_open: "Zápis ještě není otevřen.",
  closed: "Zápis je už uzavřen.",
  slot_full: "Termín je už obsazený. Vyberte jiný.",
  slot_past: "Tento termín už proběhl.",
  already_booked: "Na tuto zkoušku už termín máte a změna není povolena.",
  cancel_not_allowed: "Zrušení ani přesun termínu není povolen.",
  no_booking: "Na tuto zkoušku nemáte žádný termín.",
  conflict: "Požadavek se srazil s jiným. Zkuste to prosím znovu.",
};

const fail = (code: BookingErrorCode, message = messages[code]) => ({ ok: false as const, code, message });

class Abort extends Error {
  constructor(public result: { ok: false; code: BookingErrorCode; message: string }) {
    super(result.code);
  }
}

/**
 * Zápis studenta na termín – bezpečný i při souběhu stovek požadavků.
 *
 * Kapacitu termínu hlídá zámek řádku termínu (SELECT … FOR UPDATE): všechny
 * transakce, které přidávají rezervaci na stejný termín, se seřadí za sebou,
 * takže počet aktivních rezervací nikdy nepřekročí kapacitu. Jednu aktivní
 * rezervaci na studenta a zkoušku navíc zaručuje unikátní index v DB.
 */
export async function bookSlot(params: {
  userId: string;
  email: string;
  examId: string;
  slotId: string;
}): Promise<BookResult> {
  const { userId, email, examId, slotId } = params;
  if (!isUuid(examId) || !isUuid(slotId)) return fail("not_found");

  try {
    return await db.transaction(async (tx) => {
      const [exam] = await tx.select().from(exams).where(eq(exams.id, examId)).limit(1);
      if (!exam || exam.status !== "published") throw new Abort(fail("not_found"));

      if (exam.access === "invited") {
        const [invite] = await tx
          .select({ id: examInvites.id })
          .from(examInvites)
          .where(and(eq(examInvites.examId, examId), eq(examInvites.email, email)))
          .limit(1);
        if (!invite) throw new Abort(fail("forbidden"));
      }

      const now = new Date();
      const state = registrationState(exam, now);
      if (state === "unscheduled" || state === "scheduled") throw new Abort(fail("not_open"));
      if (state === "closed") throw new Abort(fail("closed"));

      // Zámek termínu – serializuje souběžné zápisy na stejný termín.
      const [slot] = await tx
        .select()
        .from(examSlots)
        .where(and(eq(examSlots.id, slotId), eq(examSlots.examId, examId)))
        .for("update");
      if (!slot) throw new Abort(fail("not_found"));
      if (slot.startsAt.getTime() <= now.getTime()) throw new Abort(fail("slot_past"));

      const [existing] = await tx
        .select({ id: bookings.id, slotId: bookings.slotId, startsAt: examSlots.startsAt })
        .from(bookings)
        .innerJoin(examSlots, eq(examSlots.id, bookings.slotId))
        .where(and(eq(bookings.examId, examId), eq(bookings.userId, userId), eq(bookings.status, "active")))
        .limit(1);

      if (existing?.slotId === slot.id) {
        return { ok: true as const, bookingId: existing.id, slotId: slot.id, unchanged: true, moved: false };
      }

      const [{ value: taken }] = await tx
        .select({ value: count() })
        .from(bookings)
        .where(and(eq(bookings.slotId, slot.id), eq(bookings.status, "active")));
      if (taken >= slot.capacity) throw new Abort(fail("slot_full"));

      if (existing) {
        if (!exam.allowSelfCancel || existing.startsAt.getTime() <= now.getTime()) {
          throw new Abort(fail("already_booked"));
        }
        await tx
          .update(bookings)
          .set({ status: "cancelled", cancelledAt: now, cancelledBy: "moved" })
          .where(and(eq(bookings.id, existing.id), eq(bookings.status, "active")));
      }

      const [created] = await tx
        .insert(bookings)
        .values({ examId, slotId: slot.id, userId, createdAt: now })
        .returning({ id: bookings.id });

      return { ok: true as const, bookingId: created.id, slotId: slot.id, unchanged: false, moved: Boolean(existing) };
    });
  } catch (err) {
    if (err instanceof Abort) return err.result;
    if (isUniqueViolation(err)) {
      // Souběžný požadavek téhož studenta (např. dvojklik na dva termíny).
      return fail("conflict", "Právě probíhá jiný váš zápis. Obnovte stránku.");
    }
    throw err;
  }
}

/** Student si sám zruší svůj termín. */
export async function cancelOwnBooking(params: { userId: string; examId: string }): Promise<CancelResult> {
  const { userId, examId } = params;
  if (!isUuid(examId)) return fail("not_found");
  try {
    return await db.transaction(async (tx) => {
      const [exam] = await tx.select().from(exams).where(eq(exams.id, examId)).limit(1);
      if (!exam || exam.status !== "published") throw new Abort(fail("not_found"));
      const now = new Date();
      if (!exam.allowSelfCancel) throw new Abort(fail("cancel_not_allowed"));
      if (registrationState(exam, now) !== "open") {
        throw new Abort(fail("cancel_not_allowed", "Termín lze zrušit jen během otevřeného zápisu."));
      }
      const [booking] = await tx
        .select({ id: bookings.id, startsAt: examSlots.startsAt })
        .from(bookings)
        .innerJoin(examSlots, eq(examSlots.id, bookings.slotId))
        .where(and(eq(bookings.examId, examId), eq(bookings.userId, userId), eq(bookings.status, "active")))
        .for("update", { of: bookings })
        .limit(1);
      if (!booking) throw new Abort(fail("no_booking"));
      if (booking.startsAt.getTime() <= now.getTime()) {
        throw new Abort(fail("cancel_not_allowed", "Termín, který už začal, nelze zrušit."));
      }
      await tx
        .update(bookings)
        .set({ status: "cancelled", cancelledAt: now, cancelledBy: "student" })
        .where(eq(bookings.id, booking.id));
      return { ok: true as const };
    });
  } catch (err) {
    if (err instanceof Abort) return err.result;
    throw err;
  }
}

/** Admin zruší libovolnou rezervaci (kdykoli). Vrátí údaje pro notifikaci. */
export async function adminCancelBooking(bookingId: string) {
  if (!isUuid(bookingId)) return null;
  const [row] = await db
    .update(bookings)
    .set({ status: "cancelled", cancelledAt: new Date(), cancelledBy: "admin" })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, "active")))
    .returning({ id: bookings.id, examId: bookings.examId, slotId: bookings.slotId, userId: bookings.userId });
  return row ?? null;
}

export type AdminAssignResult =
  | { ok: true; bookingId: string; userId: string; moved: boolean }
  | { ok: false; message: string };

/**
 * Admin zapíše studenta (podle e-mailu) na termín – mimo časové okno
 * i bez pozvánky. Kapacitu respektuje. Pokud student už v zkoušce termín má, přesune ho.
 */
export async function adminAssignBooking(params: { examId: string; slotId: string; email: string }): Promise<AdminAssignResult> {
  const { examId, slotId, email } = params;
  if (!isUuid(examId) || !isUuid(slotId)) return { ok: false, message: "Termín neexistuje." };
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email })
        .onConflictDoUpdate({ target: users.email, set: { email } })
        .returning({ id: users.id });

      const [slot] = await tx
        .select()
        .from(examSlots)
        .where(and(eq(examSlots.id, slotId), eq(examSlots.examId, examId)))
        .for("update");
      if (!slot) return { ok: false as const, message: "Termín neexistuje." };

      const [existing] = await tx
        .select({ id: bookings.id, slotId: bookings.slotId })
        .from(bookings)
        .where(and(eq(bookings.examId, examId), eq(bookings.userId, user.id), eq(bookings.status, "active")))
        .limit(1);
      if (existing?.slotId === slotId) {
        return { ok: false as const, message: "Student je na tomto termínu už zapsán." };
      }

      const [{ value: taken }] = await tx
        .select({ value: count() })
        .from(bookings)
        .where(and(eq(bookings.slotId, slotId), eq(bookings.status, "active")));
      if (taken >= slot.capacity) {
        return { ok: false as const, message: "Termín je plný. Nejdřív zvyšte kapacitu nebo uvolněte místo." };
      }

      const now = new Date();
      if (existing) {
        await tx
          .update(bookings)
          .set({ status: "cancelled", cancelledAt: now, cancelledBy: "moved" })
          .where(eq(bookings.id, existing.id));
      }
      const [created] = await tx
        .insert(bookings)
        .values({ examId, slotId, userId: user.id, createdAt: now })
        .returning({ id: bookings.id });
      return { ok: true as const, bookingId: created.id, userId: user.id, moved: Boolean(existing) };
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, message: "Souběžná změna – zkuste to znovu." };
    throw err;
  }
}
