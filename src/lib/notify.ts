import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { bookings, examSlots, exams, users } from "@/db/schema";
import { sendEmail } from "./email/send";
import { bookingCancelledByAdminEmail, bookingConfirmationEmail, swapDoneEmail, swapOfferEmail } from "./email/templates";
import { holdersOfSlots } from "./swaps";
import { formatDateLong, formatTime } from "./time";

async function loadBooking(bookingId: string) {
  const [row] = await db
    .select({
      bookingId: bookings.id,
      examId: exams.id,
      examTitle: exams.title,
      location: exams.location,
      sendConfirmations: exams.sendConfirmations,
      startsAt: examSlots.startsAt,
      endsAt: examSlots.endsAt,
      email: users.email,
    })
    .from(bookings)
    .innerJoin(exams, eq(exams.id, bookings.examId))
    .innerJoin(examSlots, eq(examSlots.id, bookings.slotId))
    .innerJoin(users, eq(users.id, bookings.userId))
    .where(eq(bookings.id, bookingId))
    .limit(1);
  return row ?? null;
}

/** Potvrzení po zápisu (pokud ho má zkouška zapnuté). Chyby jen loguje. */
export async function notifyBookingConfirmed(bookingId: string, moved: boolean, force = false) {
  try {
    const b = await loadBooking(bookingId);
    if (!b || (!b.sendConfirmations && !force)) return;
    await sendEmail(bookingConfirmationEmail({ to: b.email, booking: b, moved }));
  } catch (err) {
    console.error("Potvrzovací e-mail se nepodařilo odeslat:", err);
  }
}

export async function notifyBookingCancelledByAdmin(bookingId: string) {
  try {
    const b = await loadBooking(bookingId);
    if (!b) return;
    await sendEmail(bookingCancelledByAdminEmail({ to: b.email, booking: b }));
  } catch (err) {
    console.error("E-mail o zrušení se nepodařilo odeslat:", err);
  }
}

function slotLabel(startsAt: Date, endsAt: Date) {
  return `${formatDateLong(startsAt)}, ${formatTime(startsAt)}–${formatTime(endsAt)}`;
}

/** Upozorní držitele chtěných termínů, že jim někdo nabízí výměnu. */
export async function notifySwapOffer(params: { examId: string; offererUserId: string; fromSlotId: string; targetSlotIds: string[] }) {
  try {
    const [exam] = await db.select({ title: exams.title }).from(exams).where(eq(exams.id, params.examId)).limit(1);
    if (!exam) return;
    const slots = await db
      .select({ id: examSlots.id, startsAt: examSlots.startsAt, endsAt: examSlots.endsAt })
      .from(examSlots)
      .where(inArray(examSlots.id, [params.fromSlotId, ...params.targetSlotIds]));
    const label = new Map(slots.map((s) => [s.id, slotLabel(s.startsAt, s.endsAt)]));
    const holders = await holdersOfSlots(params.examId, params.targetSlotIds, params.offererUserId);
    for (const h of holders) {
      await sendEmail(
        swapOfferEmail({
          to: h.email,
          examId: params.examId,
          examTitle: exam.title,
          offeredLabel: label.get(params.fromSlotId) ?? "",
          yourLabel: label.get(h.slotId) ?? "",
        }),
      ).catch((err) => console.error("E-mail o nabídce výměny se nepodařilo odeslat:", err));
    }
  } catch (err) {
    console.error("Upozornění na nabídku výměny selhalo:", err);
  }
}

/** Po výměně pošle oběma studentům e-mail s novým termínem. */
export async function notifySwapDone(params: { bookingIds: [string, string] }) {
  try {
    const [a, b] = await Promise.all(params.bookingIds.map((id) => loadBooking(id)));
    if (!a || !b) return;
    // Po výměně má každý termín toho druhého – původní termín A = nový termín B.
    await Promise.all([
      sendEmail(swapDoneEmail({ to: a.email, booking: a, previousLabel: slotLabel(b.startsAt, b.endsAt) })),
      sendEmail(swapDoneEmail({ to: b.email, booking: b, previousLabel: slotLabel(a.startsAt, a.endsAt) })),
    ]);
  } catch (err) {
    console.error("E-mail o výměně termínu se nepodařilo odeslat:", err);
  }
}
