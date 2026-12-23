"use server";

import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { bookings, examInvites, examSlots, exams, swapOffers, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { adminAssignBooking, adminCancelBooking } from "@/lib/booking";
import { emailProvider, EmailNotConfiguredError, sendEmailsBulk } from "@/lib/email/send";
import { examInviteEmail } from "@/lib/email/templates";
import { isValidEmail, normalizeEmail, parseEmailList } from "@/lib/emails-parse";
import { isUuid } from "@/lib/ids";
import { notifyBookingCancelledByAdmin, notifyBookingConfirmed } from "@/lib/notify";
import { generateSlots, SlotGeneratorError } from "@/lib/slots";
import { dayKey, parseDateTimeLocal } from "@/lib/time";

export type ActionState = { error?: string; message?: string } | null;

function revalidateExam(examId: string) {
  revalidatePath(`/admin/exams/${examId}`, "layout");
  revalidatePath("/admin");
}

function str(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

function examIdFrom(formData: FormData): string {
  const id = str(formData, "examId");
  if (!isUuid(id)) throw new Error("Neplatné ID zkoušky.");
  return id;
}

// ---------------------------------------------------------------------------
// Zkoušky
// ---------------------------------------------------------------------------

const examSchema = z.object({
  title: z.string().trim().min(1, "Zadejte název zkoušky.").max(200, "Název je příliš dlouhý."),
  description: z.string().trim().max(5000, "Popis je příliš dlouhý."),
  location: z.string().trim().max(200, "Místo je příliš dlouhé."),
  access: z.enum(["invited", "public"]),
  status: z.enum(["draft", "published", "archived"]),
  opensAt: z.string(),
  closesAt: z.string(),
});

function parseExamForm(formData: FormData) {
  const parsed = examSchema.safeParse({
    title: str(formData, "title"),
    description: str(formData, "description"),
    location: str(formData, "location"),
    access: str(formData, "access") || "invited",
    status: str(formData, "status") || "draft",
    opensAt: str(formData, "opensAt"),
    closesAt: str(formData, "closesAt"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Neplatné údaje." } as const;
  let opensAt: Date | null;
  let closesAt: Date | null;
  try {
    opensAt = parseDateTimeLocal(parsed.data.opensAt);
    closesAt = parseDateTimeLocal(parsed.data.closesAt);
  } catch {
    return { error: "Neplatné datum nebo čas." } as const;
  }
  if (closesAt && !opensAt) return { error: "Zadáte-li konec zápisu, zadejte i začátek." } as const;
  if (opensAt && closesAt && closesAt <= opensAt) {
    return { error: "Konec zápisu musí být po jeho začátku." } as const;
  }
  return {
    data: {
      title: parsed.data.title,
      description: parsed.data.description || null,
      location: parsed.data.location || null,
      access: parsed.data.access,
      status: parsed.data.status,
      registrationOpensAt: opensAt,
      registrationClosesAt: closesAt,
      allowSelfCancel: formData.get("allowSelfCancel") === "on",
      sendConfirmations: formData.get("sendConfirmations") === "on",
      allowSwaps: formData.get("allowSwaps") === "on",
    },
  } as const;
}

export async function createExamAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const result = parseExamForm(formData);
  if ("error" in result) return { error: result.error };
  const [exam] = await db
    .insert(exams)
    .values({ ...result.data, createdBy: admin.id })
    .returning({ id: exams.id });
  revalidatePath("/admin");
  redirect(`/admin/exams/${exam.id}/slots?created=1`);
}

export async function updateExamAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const result = parseExamForm(formData);
  if ("error" in result) return { error: result.error };
  await db
    .update(exams)
    .set({ ...result.data, updatedAt: new Date() })
    .where(eq(exams.id, examId));
  revalidateExam(examId);
  return { message: "Uloženo." };
}

export async function openRegistrationNowAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const now = new Date();
  await db
    .update(exams)
    .set({
      registrationOpensAt: now,
      // Pokud byl konec v minulosti, zrušíme ho – jinak by se hned zase zavřelo.
      registrationClosesAt: sql`case when ${exams.registrationClosesAt} is not null and ${exams.registrationClosesAt} <= ${now.toISOString()}::timestamptz then null else ${exams.registrationClosesAt} end`,
      status: sql`case when ${exams.status} = 'draft' then 'published' else ${exams.status} end`,
      updatedAt: now,
    })
    .where(eq(exams.id, examId));
  revalidateExam(examId);
}

export async function closeRegistrationNowAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const now = new Date();
  await db
    .update(exams)
    .set({
      registrationClosesAt: now,
      registrationOpensAt: sql`coalesce(least(${exams.registrationOpensAt}, ${now.toISOString()}::timestamptz), ${now.toISOString()}::timestamptz)`,
      updatedAt: now,
    })
    .where(eq(exams.id, examId));
  revalidateExam(examId);
}

export async function setExamStatusAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const status = z.enum(["draft", "published", "archived"]).parse(str(formData, "status"));
  await db.update(exams).set({ status, updatedAt: new Date() }).where(eq(exams.id, examId));
  revalidateExam(examId);
}

export async function deleteExamAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  await db.delete(exams).where(eq(exams.id, examId));
  revalidatePath("/admin");
  redirect("/admin");
}

/** Kopie zkoušky (nastavení, termíny, pozvánky) jako koncept – bez rezervací. */
export async function duplicateExamAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const examId = examIdFrom(formData);
  const newId = await db.transaction(async (tx) => {
    const [src] = await tx.select().from(exams).where(eq(exams.id, examId)).limit(1);
    if (!src) throw new Error("Zkouška neexistuje.");
    const [copy] = await tx
      .insert(exams)
      .values({
        title: `${src.title} (kopie)`,
        description: src.description,
        location: src.location,
        access: src.access,
        status: "draft",
        registrationOpensAt: src.registrationOpensAt,
        registrationClosesAt: src.registrationClosesAt,
        allowSelfCancel: src.allowSelfCancel,
        sendConfirmations: src.sendConfirmations,
        allowSwaps: src.allowSwaps,
        createdBy: admin.id,
      })
      .returning({ id: exams.id });
    const slots = await tx.select().from(examSlots).where(eq(examSlots.examId, examId));
    if (slots.length) {
      await tx.insert(examSlots).values(
        slots.map((s) => ({ examId: copy.id, startsAt: s.startsAt, endsAt: s.endsAt, capacity: s.capacity })),
      );
    }
    const invites = await tx.select().from(examInvites).where(eq(examInvites.examId, examId));
    if (invites.length) {
      await tx.insert(examInvites).values(invites.map((i) => ({ examId: copy.id, email: i.email })));
    }
    return copy.id;
  });
  revalidatePath("/admin");
  redirect(`/admin/exams/${newId}`);
}

// ---------------------------------------------------------------------------
// Termíny
// ---------------------------------------------------------------------------

export async function generateSlotsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const capacity = Number(str(formData, "capacity"));
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000) {
    return { error: "Kapacita musí být celé číslo 1 – 1000." };
  }
  let generated;
  try {
    generated = generateSlots({
      dateFrom: str(formData, "dateFrom"),
      dateTo: str(formData, "dateTo") || str(formData, "dateFrom"),
      weekdays: formData.getAll("weekdays").map(Number),
      timeFrom: str(formData, "timeFrom"),
      timeTo: str(formData, "timeTo"),
      durationMinutes: Number(str(formData, "duration")),
      breakMinutes: Number(str(formData, "break") || "0"),
    });
  } catch (err) {
    if (err instanceof SlotGeneratorError) return { error: err.message };
    throw err;
  }
  if (generated.length === 0) return { error: "V zadaném rozsahu není žádný vybraný den v týdnu." };

  const [exam] = await db.select({ id: exams.id }).from(exams).where(eq(exams.id, examId)).limit(1);
  if (!exam) return { error: "Zkouška neexistuje." };

  const inserted = await db
    .insert(examSlots)
    .values(generated.map((g) => ({ examId, startsAt: g.startsAt, endsAt: g.endsAt, capacity })))
    .onConflictDoNothing({ target: [examSlots.examId, examSlots.startsAt] })
    .returning({ id: examSlots.id });

  revalidateExam(examId);
  const skipped = generated.length - inserted.length;
  return {
    message: `Přidáno termínů: ${inserted.length}.${skipped ? ` Přeskočeno (již existují): ${skipped}.` : ""}`,
  };
}

export async function deleteSlotAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const slotId = str(formData, "slotId");
  if (!isUuid(slotId)) return;
  await db.transaction(async (tx) => {
    const [slot] = await tx
      .select({ id: examSlots.id })
      .from(examSlots)
      .where(and(eq(examSlots.id, slotId), eq(examSlots.examId, examId)))
      .for("update");
    if (!slot) return;
    const [{ value }] = await tx
      .select({ value: count() })
      .from(bookings)
      .where(and(eq(bookings.slotId, slotId), eq(bookings.status, "active")));
    if (value > 0) return; // obsazený termín nemažeme
    await tx.delete(examSlots).where(eq(examSlots.id, slotId));
  });
  revalidateExam(examId);
}

export async function deleteFreeSlotsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const day = str(formData, "day"); // „yyyy-MM-dd“ nebo „all“
  await db.transaction(async (tx) => {
    const slots = await tx
      .select({ id: examSlots.id, startsAt: examSlots.startsAt })
      .from(examSlots)
      .where(eq(examSlots.examId, examId))
      .for("update");
    const candidates = slots.filter((s) => day === "all" || dayKey(s.startsAt) === day).map((s) => s.id);
    if (candidates.length === 0) return;
    const busy = await tx
      .selectDistinct({ slotId: bookings.slotId })
      .from(bookings)
      .where(and(inArray(bookings.slotId, candidates), eq(bookings.status, "active")));
    const busyIds = new Set(busy.map((b) => b.slotId));
    const toDelete = candidates.filter((id) => !busyIds.has(id));
    if (toDelete.length) await tx.delete(examSlots).where(inArray(examSlots.id, toDelete));
  });
  revalidateExam(examId);
}

export async function updateSlotCapacityAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const slotId = str(formData, "slotId");
  const capacity = Number(str(formData, "capacity"));
  if (!isUuid(slotId) || !Number.isInteger(capacity) || capacity < 1 || capacity > 1000) {
    return { error: "Kapacita 1 – 1000." };
  }
  const result = await db.transaction(async (tx) => {
    const [slot] = await tx
      .select({ id: examSlots.id })
      .from(examSlots)
      .where(and(eq(examSlots.id, slotId), eq(examSlots.examId, examId)))
      .for("update");
    if (!slot) return { error: "Termín neexistuje." };
    const [{ value }] = await tx
      .select({ value: count() })
      .from(bookings)
      .where(and(eq(bookings.slotId, slotId), eq(bookings.status, "active")));
    if (capacity < value) return { error: `Na termínu je už zapsáno ${value}.` };
    await tx.update(examSlots).set({ capacity }).where(eq(examSlots.id, slotId));
    return { message: "✓" };
  });
  revalidateExam(examId);
  return result;
}

// ---------------------------------------------------------------------------
// Rezervace
// ---------------------------------------------------------------------------

export async function adminCancelBookingAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const bookingId = str(formData, "bookingId");
  const notify = formData.get("notify") === "on";
  const cancelled = await adminCancelBooking(bookingId);
  if (cancelled && cancelled.examId === examId && notify) {
    after(() => notifyBookingCancelledByAdmin(cancelled.id));
  }
  revalidateExam(examId);
}

export async function adminAssignAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const email = normalizeEmail(str(formData, "email"));
  const slotId = str(formData, "slotId");
  if (!isValidEmail(email)) return { error: "Zadejte platný e-mail." };
  if (!isUuid(slotId)) return { error: "Vyberte termín." };
  const result = await adminAssignBooking({ examId, slotId, email });
  if (!result.ok) return { error: result.message };
  if (formData.get("notify") === "on") {
    after(() => notifyBookingConfirmed(result.bookingId, result.moved, true));
  }
  revalidateExam(examId);
  return { message: result.moved ? "Student přesunut." : "Student zapsán." };
}

// ---------------------------------------------------------------------------
// Pozvánky
// ---------------------------------------------------------------------------

const SEND_BUDGET_MS = 45_000;

async function sendInvitesFor(examId: string, inviteIds: string[] | "unsent" | "all") {
  const [exam] = await db.select().from(exams).where(eq(exams.id, examId)).limit(1);
  if (!exam) return { error: "Zkouška neexistuje." };
  if (exam.status !== "published") {
    return { error: "Zkouška není zveřejněna – nejdřív ji zveřejněte." };
  }
  if (!emailProvider()) return { error: new EmailNotConfiguredError().message };

  const where =
    inviteIds === "all"
      ? eq(examInvites.examId, examId)
      : inviteIds === "unsent"
        ? and(eq(examInvites.examId, examId), isNull(examInvites.emailSentAt))
        : and(eq(examInvites.examId, examId), inArray(examInvites.id, inviteIds));
  const targets = await db.select({ id: examInvites.id, email: examInvites.email }).from(examInvites).where(where);
  if (targets.length === 0) return { message: "Není komu poslat." };

  const deadline = Date.now() + SEND_BUDGET_MS;
  const results = await sendEmailsBulk(
    targets.map((t) => examInviteEmail({ to: t.email, exam })),
    deadline,
  );

  const sentEmails = results.filter((r) => r.ok).map((r) => r.to);
  if (sentEmails.length) {
    await db
      .update(examInvites)
      .set({ emailSentAt: new Date(), emailError: null })
      .where(and(eq(examInvites.examId, examId), inArray(examInvites.email, sentEmails)));
  }
  const failed = results.filter((r) => !r.ok);
  for (const f of failed) {
    await db
      .update(examInvites)
      .set({ emailError: (f.error ?? "Neznámá chyba").slice(0, 500) })
      .where(and(eq(examInvites.examId, examId), eq(examInvites.email, f.to)));
  }
  const remaining = targets.length - results.length;
  const parts = [`Odesláno ${sentEmails.length} z ${targets.length}.`];
  if (failed.length) parts.push(`Selhalo: ${failed.length}.`);
  if (remaining) parts.push(`Zbývá ${remaining} – klikněte znovu na „Odeslat neodeslaným“.`);
  return failed.length || remaining ? { error: parts.join(" ") } : { message: parts.join(" ") };
}

export async function addInvitesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const { valid, invalid } = parseEmailList(str(formData, "emails"));
  if (valid.length === 0) {
    return { error: invalid.length ? `Žádný platný e-mail. Neplatné: ${invalid.slice(0, 5).join(", ")}` : "Vložte alespoň jeden e-mail." };
  }
  if (valid.length > 2000) return { error: "Najednou nejvýše 2000 e-mailů." };
  const inserted = await db
    .insert(examInvites)
    .values(valid.map((email) => ({ examId, email })))
    .onConflictDoNothing({ target: [examInvites.examId, examInvites.email] })
    .returning({ id: examInvites.id });

  const parts = [`Přidáno: ${inserted.length}.`];
  if (valid.length - inserted.length) parts.push(`Už v seznamu: ${valid.length - inserted.length}.`);
  if (invalid.length) parts.push(`Neplatné (přeskočeno): ${invalid.slice(0, 10).join(", ")}${invalid.length > 10 ? "…" : ""}`);

  let sendResult: ActionState = null;
  if (formData.get("sendNow") === "on" && inserted.length) {
    sendResult = await sendInvitesFor(examId, inserted.map((i) => i.id));
  }
  revalidateExam(examId);
  if (sendResult?.error) return { error: `${parts.join(" ")} ${sendResult.error}` };
  if (sendResult?.message) parts.push(sendResult.message);
  return invalid.length ? { error: parts.join(" ") } : { message: parts.join(" ") };
}

export async function sendInvitesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const mode = str(formData, "mode") === "all" ? "all" : "unsent";
  const result = await sendInvitesFor(examId, mode);
  revalidateExam(examId);
  return result;
}

export async function resendInviteAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const inviteId = str(formData, "inviteId");
  if (!isUuid(inviteId)) return;
  await sendInvitesFor(examId, [inviteId]);
  revalidateExam(examId);
}

export async function removeInviteAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const examId = examIdFrom(formData);
  const inviteId = str(formData, "inviteId");
  if (!isUuid(inviteId)) return;
  // Odebraný žák přijde i o termín (a otevřenou nabídku na burze) –
  // po opětovném přidání začíná bez termínu.
  const cancelledIds = await db.transaction(async (tx) => {
    const [invite] = await tx
      .delete(examInvites)
      .where(and(eq(examInvites.id, inviteId), eq(examInvites.examId, examId)))
      .returning({ email: examInvites.email });
    if (!invite) return [];
    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, invite.email)).limit(1);
    if (!user) return [];
    await tx
      .update(swapOffers)
      .set({ status: "cancelled" })
      .where(and(eq(swapOffers.examId, examId), eq(swapOffers.userId, user.id), eq(swapOffers.status, "open")));
    const cancelled = await tx
      .update(bookings)
      .set({ status: "cancelled", cancelledAt: new Date(), cancelledBy: "admin" })
      .where(and(eq(bookings.examId, examId), eq(bookings.userId, user.id), eq(bookings.status, "active")))
      .returning({ id: bookings.id });
    return cancelled.map((b) => b.id);
  });
  for (const id of cancelledIds) after(() => notifyBookingCancelledByAdmin(id));
  revalidateExam(examId);
}
