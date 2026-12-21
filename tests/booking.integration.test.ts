/**
 * Integrační test souběhu zápisu. Spouští se jen s TEST_DATABASE_URL
 * (prázdná testovací databáze – tabulky se smažou!):
 *   TEST_DATABASE_URL=postgres://... npm test
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const TEST_DB = process.env.TEST_DATABASE_URL;

describe.skipIf(!TEST_DB)("bookSlot – souběh", () => {
  let mod: typeof import("@/lib/booking");
  let swaps: typeof import("@/lib/swaps");
  let dbm: typeof import("@/db");
  let schema: typeof import("@/db/schema");
  let sqlTag: typeof import("drizzle-orm").sql;

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB;
    process.env.DATABASE_POOL_MAX = "20";
    dbm = await import("@/db");
    schema = await import("@/db/schema");
    mod = await import("@/lib/booking");
    swaps = await import("@/lib/swaps");
    sqlTag = (await import("drizzle-orm")).sql;
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(dbm.db, { migrationsFolder: "./drizzle" });
  });

  beforeEach(async () => {
    await dbm.db.execute(
      sqlTag`TRUNCATE swap_offer_targets, swap_offers, bookings, exam_invites, exam_slots, exams, sessions, login_tokens, users CASCADE`,
    );
  });

  afterAll(async () => {
    if (!dbm) return;
    await dbm.closeDb();
  });

  async function setup(opts: { capacity?: number; slots?: number; access?: "public" | "invited"; opensInMs?: number; allowSelfCancel?: boolean } = {}) {
    const { db } = dbm;
    const { exams, examSlots } = schema;
    const [exam] = await db
      .insert(exams)
      .values({
        title: "Test",
        status: "published",
        access: opts.access ?? "public",
        registrationOpensAt: new Date(Date.now() + (opts.opensInMs ?? -1000)),
        allowSelfCancel: opts.allowSelfCancel ?? true,
      })
      .returning();
    const slotValues = Array.from({ length: opts.slots ?? 1 }, (_, i) => ({
      examId: exam.id,
      startsAt: new Date(Date.now() + 86_400_000 + i * 900_000),
      endsAt: new Date(Date.now() + 86_400_000 + (i + 1) * 900_000),
      capacity: opts.capacity ?? 1,
    }));
    const slots = await db.insert(examSlots).values(slotValues).returning();
    return { exam, slots };
  }

  async function createUsers(n: number) {
    const { db } = dbm;
    return db
      .insert(schema.users)
      .values(Array.from({ length: n }, (_, i) => ({ email: `student${i}@skola.cz` })))
      .returning();
  }

  async function activeCounts(examId: string) {
    const res = await dbm.db.execute<{ slot_id: string; n: number }>(
      sqlTag`SELECT slot_id, count(*)::int AS n FROM bookings WHERE exam_id = ${examId} AND status = 'active' GROUP BY slot_id`,
    );
    return res.rows;
  }

  it("200 studentů najednou na 1 místo → přesně 1 úspěch", async () => {
    const { exam, slots } = await setup({ capacity: 1 });
    const users = await createUsers(200);
    const results = await Promise.all(
      users.map((u) => mod.bookSlot({ userId: u.id, email: u.email, examId: exam.id, slotId: slots[0].id })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.code === "slot_full")).toHaveLength(199);
    expect(await activeCounts(exam.id)).toEqual([{ slot_id: slots[0].id, n: 1 }]);
  });

  it("kapacita 3, 60 studentů → přesně 3", async () => {
    const { exam, slots } = await setup({ capacity: 3 });
    const users = await createUsers(60);
    const results = await Promise.all(
      users.map((u) => mod.bookSlot({ userId: u.id, email: u.email, examId: exam.id, slotId: slots[0].id })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(3);
  });

  it("jeden student kliká najednou na 10 termínů → má nejvýše 1 aktivní", async () => {
    const { exam, slots } = await setup({ slots: 10 });
    const [u] = await createUsers(1);
    await Promise.all(
      slots.map((s) => mod.bookSlot({ userId: u.id, email: u.email, examId: exam.id, slotId: s.id })),
    );
    const rows = await activeCounts(exam.id);
    expect(rows.reduce((a, r) => a + r.n, 0)).toBe(1);
  });

  it("chaos: 150 studentů, 40 termínů × 2 místa, náhodné kliky a přesuny", async () => {
    const { exam, slots } = await setup({ slots: 40, capacity: 2 });
    const users = await createUsers(150);
    const attempts = users.flatMap((u) =>
      Array.from({ length: 3 }, () => ({ u, s: slots[Math.floor(Math.random() * slots.length)] })),
    );
    attempts.sort(() => Math.random() - 0.5);
    await Promise.all(
      attempts.map(({ u, s }) => mod.bookSlot({ userId: u.id, email: u.email, examId: exam.id, slotId: s.id })),
    );
    const rows = await activeCounts(exam.id);
    for (const r of rows) expect(r.n).toBeLessThanOrEqual(2);
    const perUser = await dbm.db.execute<{ n: number }>(
      sqlTag`SELECT count(*)::int AS n FROM bookings WHERE exam_id = ${exam.id} AND status='active' GROUP BY user_id HAVING count(*) > 1`,
    );
    expect(perUser.rows).toHaveLength(0);
    expect(rows.reduce((a, r) => a + r.n, 0)).toBeLessThanOrEqual(80);
  });

  it("před otevřením → not_open, bez pozvánky → forbidden", async () => {
    const [u] = await createUsers(1);
    const a = await setup({ opensInMs: 60_000 });
    const r1 = await mod.bookSlot({ userId: u.id, email: u.email, examId: a.exam.id, slotId: a.slots[0].id });
    expect(r1).toMatchObject({ ok: false, code: "not_open" });

    const b = await setup({ access: "invited" });
    const r2 = await mod.bookSlot({ userId: u.id, email: u.email, examId: b.exam.id, slotId: b.slots[0].id });
    expect(r2).toMatchObject({ ok: false, code: "forbidden" });

    await dbm.db.insert(schema.examInvites).values({ examId: b.exam.id, email: u.email });
    const r3 = await mod.bookSlot({ userId: u.id, email: u.email, examId: b.exam.id, slotId: b.slots[0].id });
    expect(r3.ok).toBe(true);
  });

  it("termín z jiné zkoušky nelze použít", async () => {
    const [u] = await createUsers(1);
    const a = await setup();
    const b = await setup();
    const r = await mod.bookSlot({ userId: u.id, email: u.email, examId: a.exam.id, slotId: b.slots[0].id });
    expect(r).toMatchObject({ ok: false, code: "not_found" });
  });

  it("přesun a zrušení", async () => {
    const [u] = await createUsers(1);
    const { exam, slots } = await setup({ slots: 2 });
    const r1 = await mod.bookSlot({ userId: u.id, email: u.email, examId: exam.id, slotId: slots[0].id });
    expect(r1).toMatchObject({ ok: true, moved: false, unchanged: false });
    const again = await mod.bookSlot({ userId: u.id, email: u.email, examId: exam.id, slotId: slots[0].id });
    expect(again).toMatchObject({ ok: true, unchanged: true });
    const r2 = await mod.bookSlot({ userId: u.id, email: u.email, examId: exam.id, slotId: slots[1].id });
    expect(r2).toMatchObject({ ok: true, moved: true });
    expect(await activeCounts(exam.id)).toEqual([{ slot_id: slots[1].id, n: 1 }]);
    expect(await mod.cancelOwnBooking({ userId: u.id, examId: exam.id })).toEqual({ ok: true });
    expect(await activeCounts(exam.id)).toEqual([]);
    expect(await mod.cancelOwnBooking({ userId: u.id, examId: exam.id })).toMatchObject({ ok: false, code: "no_booking" });
  });

  it("bez povoleného přesunu → already_booked", async () => {
    const [u] = await createUsers(1);
    const { exam, slots } = await setup({ slots: 2, allowSelfCancel: false });
    await mod.bookSlot({ userId: u.id, email: u.email, examId: exam.id, slotId: slots[0].id });
    const r = await mod.bookSlot({ userId: u.id, email: u.email, examId: exam.id, slotId: slots[1].id });
    expect(r).toMatchObject({ ok: false, code: "already_booked" });
    expect(await mod.cancelOwnBooking({ userId: u.id, examId: exam.id })).toMatchObject({ ok: false, code: "cancel_not_allowed" });
  });

  it("admin zápis respektuje kapacitu", async () => {
    const { exam, slots } = await setup({ capacity: 1 });
    const r1 = await mod.adminAssignBooking({ examId: exam.id, slotId: slots[0].id, email: "a@skola.cz" });
    expect(r1.ok).toBe(true);
    const r2 = await mod.adminAssignBooking({ examId: exam.id, slotId: slots[0].id, email: "b@skola.cz" });
    expect(r2.ok).toBe(false);
  });

  async function slotOf(examId: string, userId: string) {
    const r = await dbm.db.execute<{ slot_id: string }>(
      sqlTag`SELECT slot_id FROM bookings WHERE exam_id = ${examId} AND user_id = ${userId} AND status = 'active'`,
    );
    return r.rows[0]?.slot_id ?? null;
  }

  it("burza: výměna dvou termínů", async () => {
    const { exam, slots } = await setup({ slots: 3 });
    const [a, b, c] = await createUsers(3);
    for (const [u, s] of [[a, slots[0]], [b, slots[1]], [c, slots[2]]] as const) {
      expect((await mod.bookSlot({ userId: u.id, email: u.email, examId: exam.id, slotId: s.id })).ok).toBe(true);
    }
    const offer = await swaps.createSwapOffer({ userId: a.id, examId: exam.id, targetSlotIds: [slots[1].id] });
    expect(offer.ok).toBe(true);
    if (!offer.ok) return;
    // C nemá chtěný termín → nemůže přijmout
    expect((await swaps.acceptSwapOffer({ userId: c.id, examId: exam.id, offerId: offer.offerId })).ok).toBe(false);
    // A nemůže přijmout vlastní
    expect((await swaps.acceptSwapOffer({ userId: a.id, examId: exam.id, offerId: offer.offerId })).ok).toBe(false);
    const r = await swaps.acceptSwapOffer({ userId: b.id, examId: exam.id, offerId: offer.offerId });
    expect(r.ok).toBe(true);
    expect(await slotOf(exam.id, a.id)).toBe(slots[1].id);
    expect(await slotOf(exam.id, b.id)).toBe(slots[0].id);
    // podruhé už neplatí
    expect((await swaps.acceptSwapOffer({ userId: b.id, examId: exam.id, offerId: offer.offerId })).ok).toBe(false);
  });

  it("burza: dva držitelé (kapacita 2) přijmou naráz → vymění jen jeden", async () => {
    const { exam, slots } = await setup({ slots: 2, capacity: 2 });
    const [a, b, c] = await createUsers(3);
    await mod.bookSlot({ userId: a.id, email: a.email, examId: exam.id, slotId: slots[0].id });
    await mod.bookSlot({ userId: b.id, email: b.email, examId: exam.id, slotId: slots[1].id });
    await mod.bookSlot({ userId: c.id, email: c.email, examId: exam.id, slotId: slots[1].id });
    const offer = await swaps.createSwapOffer({ userId: a.id, examId: exam.id, targetSlotIds: [slots[1].id] });
    if (!offer.ok) throw new Error(offer.message);
    const results = await Promise.all([
      swaps.acceptSwapOffer({ userId: b.id, examId: exam.id, offerId: offer.offerId }),
      swaps.acceptSwapOffer({ userId: c.id, examId: exam.id, offerId: offer.offerId }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const counts = await activeCounts(exam.id);
    expect(counts.find((x) => x.slot_id === slots[0].id)?.n).toBe(1);
    expect(counts.find((x) => x.slot_id === slots[1].id)?.n).toBe(2);
    expect(await slotOf(exam.id, a.id)).toBe(slots[1].id);
  });

  it("burza: nabídka propadne, když nabízející mezitím změní termín; souběh s přesunem je konzistentní", async () => {
    const { exam, slots } = await setup({ slots: 3 });
    const [a, b] = await createUsers(2);
    await mod.bookSlot({ userId: a.id, email: a.email, examId: exam.id, slotId: slots[0].id });
    await mod.bookSlot({ userId: b.id, email: b.email, examId: exam.id, slotId: slots[1].id });
    const offer = await swaps.createSwapOffer({ userId: a.id, examId: exam.id, targetSlotIds: [slots[1].id] });
    if (!offer.ok) throw new Error(offer.message);
    // A se přesune na volný termín a zároveň B přijímá
    await Promise.all([
      mod.bookSlot({ userId: a.id, email: a.email, examId: exam.id, slotId: slots[2].id }),
      swaps.acceptSwapOffer({ userId: b.id, examId: exam.id, offerId: offer.offerId }),
    ]);
    const counts = await activeCounts(exam.id);
    for (const c of counts) expect(c.n).toBeLessThanOrEqual(1);
    expect(counts.reduce((x, c) => x + c.n, 0)).toBe(2);
    // po přesunu už nabídka neplatí
    const again = await swaps.acceptSwapOffer({ userId: b.id, examId: exam.id, offerId: offer.offerId });
    expect(again.ok).toBe(false);
  });

  it("burza: vypnutá u zkoušky", async () => {
    const { exam, slots } = await setup({ slots: 2 });
    await dbm.db.update(schema.exams).set({ allowSwaps: false });
    const [a] = await createUsers(1);
    await mod.bookSlot({ userId: a.id, email: a.email, examId: exam.id, slotId: slots[0].id });
    const r = await swaps.createSwapOffer({ userId: a.id, examId: exam.id, targetSlotIds: [slots[1].id] });
    expect(r.ok).toBe(false);
  });
});
