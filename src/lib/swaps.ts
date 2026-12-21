import "server-only";
import { and, asc, count, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { bookings, examSlots, exams, swapOffers, swapOfferTargets, users } from "@/db/schema";
import { isUniqueViolation, pgErrorCode } from "./db-errors";
import { isUuid } from "./ids";

export type SwapResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };

const MAX_TARGETS = 50;
const MAX_OFFERS_PER_HOUR = 10;

class Abort extends Error {
  constructor(public msg: string) {
    super(msg);
  }
}

const fail = (message: string) => ({ ok: false as const, message });

/** Vytvoří (nebo nahradí) nabídku výměny: „dám svůj termín, chci některý z cílových“. */
export async function createSwapOffer(params: {
  userId: string;
  examId: string;
  targetSlotIds: string[];
}): Promise<SwapResult<{ offerId: string; fromSlotId: string; targetSlotIds: string[] }>> {
  const { userId, examId } = params;
  const targetSlotIds = [...new Set(params.targetSlotIds)];
  if (!isUuid(examId) || targetSlotIds.length === 0 || !targetSlotIds.every(isUuid)) {
    return fail("Vyberte alespoň jeden termín.");
  }
  if (targetSlotIds.length > MAX_TARGETS) return fail(`Nejvýše ${MAX_TARGETS} termínů.`);

  try {
    return await db.transaction(async (tx) => {
      const [exam] = await tx.select().from(exams).where(eq(exams.id, examId)).limit(1);
      if (!exam || exam.status !== "published" || !exam.allowSwaps) throw new Abort("Burza termínů není povolena.");

      const now = new Date();
      const [mine] = await tx
        .select({ slotId: bookings.slotId, startsAt: examSlots.startsAt })
        .from(bookings)
        .innerJoin(examSlots, eq(examSlots.id, bookings.slotId))
        .where(and(eq(bookings.examId, examId), eq(bookings.userId, userId), eq(bookings.status, "active")))
        .limit(1);
      if (!mine) throw new Abort("Nemáte termín, který byste mohli nabídnout.");
      if (mine.startsAt <= now) throw new Abort("Váš termín už proběhl.");

      const targets = await tx
        .select({ id: examSlots.id })
        .from(examSlots)
        .where(
          and(
            eq(examSlots.examId, examId),
            inArray(examSlots.id, targetSlotIds),
            ne(examSlots.id, mine.slotId),
            gt(examSlots.startsAt, now),
          ),
        );
      if (targets.length !== targetSlotIds.length) throw new Abort("Neplatný výběr termínů.");

      const [{ value: recent }] = await tx
        .select({ value: count() })
        .from(swapOffers)
        .where(
          and(
            eq(swapOffers.examId, examId),
            eq(swapOffers.userId, userId),
            gt(swapOffers.createdAt, new Date(now.getTime() - 3_600_000)),
          ),
        );
      if (recent >= MAX_OFFERS_PER_HOUR) throw new Abort("Příliš mnoho nabídek. Zkuste to později.");

      await tx
        .update(swapOffers)
        .set({ status: "cancelled" })
        .where(and(eq(swapOffers.examId, examId), eq(swapOffers.userId, userId), eq(swapOffers.status, "open")));

      const [offer] = await tx
        .insert(swapOffers)
        .values({ examId, userId, fromSlotId: mine.slotId, createdAt: now })
        .returning({ id: swapOffers.id });
      await tx.insert(swapOfferTargets).values(targetSlotIds.map((slotId) => ({ offerId: offer.id, slotId })));

      return { ok: true as const, offerId: offer.id, fromSlotId: mine.slotId, targetSlotIds };
    });
  } catch (err) {
    if (err instanceof Abort) return fail(err.msg);
    if (isUniqueViolation(err)) return fail("Souběžná změna – zkuste to znovu.");
    throw err;
  }
}

export async function cancelSwapOffer(params: { userId: string; examId: string }): Promise<SwapResult> {
  if (!isUuid(params.examId)) return fail("Nabídka neexistuje.");
  await db
    .update(swapOffers)
    .set({ status: "cancelled" })
    .where(and(eq(swapOffers.examId, params.examId), eq(swapOffers.userId, params.userId), eq(swapOffers.status, "open")));
  return { ok: true };
}

/**
 * Přijetí nabídky = atomická výměna termínů dvou studentů.
 * Pořadí zámků (termíny → rezervace) je stejné jako při zápisu, takže nevznikne deadlock;
 * po zamčení se vše znovu ověří, aby výměna nikdy neproběhla nad zastaralými daty.
 */
export async function acceptSwapOffer(params: {
  userId: string;
  examId: string;
  offerId: string;
}): Promise<SwapResult<{ offererUserId: string; offererBookingId: string; acceptorBookingId: string }>> {
  const { userId, examId, offerId } = params;
  if (!isUuid(examId) || !isUuid(offerId)) return fail("Nabídka neexistuje.");

  try {
    return await db.transaction(async (tx) => {
      const [exam] = await tx.select().from(exams).where(eq(exams.id, examId)).limit(1);
      if (!exam || exam.status !== "published" || !exam.allowSwaps) throw new Abort("Burza termínů není povolena.");

      const [offer] = await tx
        .select()
        .from(swapOffers)
        .where(and(eq(swapOffers.id, offerId), eq(swapOffers.examId, examId), eq(swapOffers.status, "open")))
        .for("update");
      if (!offer) throw new Abort("Nabídka už neplatí.");
      if (offer.userId === userId) throw new Abort("Vlastní nabídku nelze přijmout.");

      const activeOf = (uid: string) =>
        tx
          .select({ id: bookings.id, slotId: bookings.slotId })
          .from(bookings)
          .where(and(eq(bookings.examId, examId), eq(bookings.userId, uid), eq(bookings.status, "active")))
          .limit(1);

      const [acceptor] = await activeOf(userId);
      if (!acceptor) throw new Abort("Nemáte termín k výměně.");
      const [offerer] = await activeOf(offer.userId);
      if (!offerer || offerer.slotId !== offer.fromSlotId) {
        await tx.update(swapOffers).set({ status: "cancelled" }).where(eq(swapOffers.id, offer.id));
        return fail("Nabídka už neplatí.");
      }

      const [target] = await tx
        .select({ slotId: swapOfferTargets.slotId })
        .from(swapOfferTargets)
        .where(and(eq(swapOfferTargets.offerId, offer.id), eq(swapOfferTargets.slotId, acceptor.slotId)))
        .limit(1);
      if (!target) throw new Abort("Nabídka se netýká vašeho termínu.");

      // Zámky termínů v pevném pořadí.
      const slotIds = [offer.fromSlotId, acceptor.slotId].sort();
      const slots = await tx
        .select({ id: examSlots.id, startsAt: examSlots.startsAt })
        .from(examSlots)
        .where(inArray(examSlots.id, slotIds))
        .orderBy(asc(examSlots.id))
        .for("update");
      const now = new Date();
      if (slots.length !== 2 || slots.some((s) => s.startsAt <= now)) throw new Abort("Termín už proběhl.");

      // Zámky rezervací a opětovné ověření po zamčení.
      const locked = await tx
        .select({ id: bookings.id, slotId: bookings.slotId, userId: bookings.userId, status: bookings.status })
        .from(bookings)
        .where(inArray(bookings.id, [offerer.id, acceptor.id]))
        .orderBy(asc(bookings.id))
        .for("update");
      const lo = locked.find((b) => b.id === offerer.id);
      const la = locked.find((b) => b.id === acceptor.id);
      if (
        !lo || !la ||
        lo.status !== "active" || la.status !== "active" ||
        lo.slotId !== offer.fromSlotId || la.slotId !== acceptor.slotId
      ) {
        throw new Abort("Termíny se mezitím změnily. Obnovte stránku.");
      }

      await tx.update(bookings).set({ slotId: acceptor.slotId }).where(eq(bookings.id, offerer.id));
      await tx.update(bookings).set({ slotId: offer.fromSlotId }).where(eq(bookings.id, acceptor.id));
      await tx
        .update(swapOffers)
        .set({ status: "accepted", acceptedAt: now, acceptedByUserId: userId, toSlotId: acceptor.slotId })
        .where(eq(swapOffers.id, offer.id));
      // Ostatní otevřené nabídky obou studentů už neplatí (mají jiný termín).
      await tx
        .update(swapOffers)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(swapOffers.examId, examId),
            eq(swapOffers.status, "open"),
            inArray(swapOffers.userId, [offer.userId, userId]),
          ),
        );

      return { ok: true as const, offererUserId: offer.userId, offererBookingId: offerer.id, acceptorBookingId: acceptor.id };
    });
  } catch (err) {
    if (err instanceof Abort) return fail(err.msg);
    const code = pgErrorCode(err);
    if (code === "40P01" || code === "40001" || isUniqueViolation(err)) return fail("Souběžná změna – zkuste to znovu.");
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Data pro stránku
// ---------------------------------------------------------------------------

export interface SwapViewData {
  enabled: boolean;
  myOffer: { id: string; fromSlotId: string; targetSlotIds: string[] } | null;
  incoming: { id: string; fromSlotId: string }[];
}

export async function getSwapView(examId: string, userId: string, mySlotId: string | null): Promise<Omit<SwapViewData, "enabled">> {
  // Moje otevřená nabídka – platí jen, pokud mám stále nabízený termín.
  const [offer] = await db
    .select({ id: swapOffers.id, fromSlotId: swapOffers.fromSlotId })
    .from(swapOffers)
    .where(and(eq(swapOffers.examId, examId), eq(swapOffers.userId, userId), eq(swapOffers.status, "open")))
    .limit(1);
  let myOffer: SwapViewData["myOffer"] = null;
  if (offer && offer.fromSlotId === mySlotId) {
    const targets = await db
      .select({ slotId: swapOfferTargets.slotId })
      .from(swapOfferTargets)
      .where(eq(swapOfferTargets.offerId, offer.id));
    myOffer = { ...offer, targetSlotIds: targets.map((t) => t.slotId) };
  }

  let incoming: SwapViewData["incoming"] = [];
  if (mySlotId) {
    incoming = await db
      .select({ id: swapOffers.id, fromSlotId: swapOffers.fromSlotId })
      .from(swapOffers)
      .innerJoin(
        bookings,
        and(
          eq(bookings.userId, swapOffers.userId),
          eq(bookings.examId, swapOffers.examId),
          eq(bookings.status, "active"),
          eq(bookings.slotId, swapOffers.fromSlotId),
        ),
      )
      .innerJoin(
        swapOfferTargets,
        and(eq(swapOfferTargets.offerId, swapOffers.id), eq(swapOfferTargets.slotId, mySlotId)),
      )
      .where(and(eq(swapOffers.examId, examId), eq(swapOffers.status, "open"), ne(swapOffers.userId, userId)))
      .orderBy(asc(swapOffers.createdAt));
  }
  return { myOffer, incoming };
}

/** Historie výměn pro admina. */
export async function getAcceptedSwaps(examId: string) {
  const acceptor = alias(users, "acceptor");
  return db
    .select({
      id: swapOffers.id,
      acceptedAt: swapOffers.acceptedAt,
      fromSlotId: swapOffers.fromSlotId,
      toSlotId: swapOffers.toSlotId,
      offerer: sql<string>`coalesce(${users.name}, ${users.email})`,
      acceptor: sql<string | null>`coalesce(${acceptor.name}, ${acceptor.email})`,
    })
    .from(swapOffers)
    .innerJoin(users, eq(users.id, swapOffers.userId))
    .leftJoin(acceptor, eq(acceptor.id, swapOffers.acceptedByUserId))
    .where(and(eq(swapOffers.examId, examId), eq(swapOffers.status, "accepted")))
    .orderBy(asc(swapOffers.acceptedAt));
}

/** Aktivní rezervace (e-maily) v daných termínech – komu poslat upozornění na nabídku. */
export async function holdersOfSlots(examId: string, slotIds: string[], exceptUserId: string) {
  if (slotIds.length === 0) return [];
  return db
    .select({ email: users.email, slotId: bookings.slotId })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.userId))
    .where(
      and(
        eq(bookings.examId, examId),
        eq(bookings.status, "active"),
        inArray(bookings.slotId, slotIds),
        ne(bookings.userId, exceptUserId),
      ),
    );
}
