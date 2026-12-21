import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Vždy malými písmeny a bez mezer. */
  email: text("email").notNull().unique(),
  name: text("name"),
  role: text("role", { enum: ["student", "admin"] }).notNull().default("student"),
  createdAt: createdAt(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
});

export const loginTokens = pgTable(
  "login_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    linkTokenHash: text("link_token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    usedAt: timestamp("used_at", { withTimezone: true }),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [
    index("login_tokens_email_idx").on(t.email, t.createdAt),
    index("login_tokens_ip_idx").on(t.ip, t.createdAt),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const exams = pgTable(
  "exams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    description: text("description"),
    location: text("location"),
    status: text("status", { enum: ["draft", "published", "archived"] })
      .notNull()
      .default("draft"),
    /** invited = jen pozvané e-maily, public = kdokoli přihlášený. */
    access: text("access", { enum: ["invited", "public"] })
      .notNull()
      .default("invited"),
    /** Kdy se otevře zápis (null = nenaplánováno). */
    registrationOpensAt: timestamp("registration_opens_at", { withTimezone: true }),
    /** Kdy se zápis zavře (null = otevřeno, dokud termíny neproběhnou). */
    registrationClosesAt: timestamp("registration_closes_at", { withTimezone: true }),
    /** Může si student sám zrušit / přesunout termín, dokud je zápis otevřen? */
    allowSelfCancel: boolean("allow_self_cancel").notNull().default(true),
    /** Posílat e-mail s potvrzením po zápisu na termín? */
    sendConfirmations: boolean("send_confirmations").notNull().default(true),
    /** Povolit burzu termínů (výměny mezi studenty)? */
    allowSwaps: boolean("allow_swaps").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("exams_status_idx").on(t.status)],
);

export const examSlots = pgTable(
  "exam_slots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    capacity: integer("capacity").notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("exam_slots_exam_start_uq").on(t.examId, t.startsAt),
    check("exam_slots_capacity_chk", sql`${t.capacity} >= 1`),
    check("exam_slots_range_chk", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    slotId: uuid("slot_id")
      .notNull()
      .references(() => examSlots.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["active", "cancelled"] }).notNull().default("active"),
    createdAt: createdAt(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by", { enum: ["student", "admin", "moved"] }),
  },
  (t) => [
    // Jeden student může mít v jedné zkoušce nejvýše jednu aktivní rezervaci.
    uniqueIndex("bookings_one_active_per_exam_uq")
      .on(t.examId, t.userId)
      .where(sql`${t.status} = 'active'`),
    index("bookings_slot_active_idx").on(t.slotId).where(sql`${t.status} = 'active'`),
    index("bookings_user_idx").on(t.userId),
  ],
);

export const examInvites = pgTable(
  "exam_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    createdAt: createdAt(),
    emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
    emailError: text("email_error"),
  },
  (t) => [
    uniqueIndex("exam_invites_exam_email_uq").on(t.examId, t.email),
    index("exam_invites_email_idx").on(t.email),
  ],
);

/** Nabídka výměny termínu: „dám from_slot, chci některý z cílových termínů“. */
export const swapOffers = pgTable(
  "swap_offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    fromSlotId: uuid("from_slot_id")
      .notNull()
      .references(() => examSlots.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["open", "accepted", "cancelled"] }).notNull().default("open"),
    createdAt: createdAt(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedByUserId: uuid("accepted_by_user_id").references(() => users.id, { onDelete: "set null" }),
    /** Termín, který nabízející výměnou získal. */
    toSlotId: uuid("to_slot_id").references(() => examSlots.id, { onDelete: "set null" }),
  },
  (t) => [
    // Nejvýše jedna otevřená nabídka na studenta a zkoušku.
    uniqueIndex("swap_offers_one_open_uq")
      .on(t.examId, t.userId)
      .where(sql`${t.status} = 'open'`),
    index("swap_offers_exam_status_idx").on(t.examId, t.status),
  ],
);

export const swapOfferTargets = pgTable(
  "swap_offer_targets",
  {
    offerId: uuid("offer_id")
      .notNull()
      .references(() => swapOffers.id, { onDelete: "cascade" }),
    slotId: uuid("slot_id")
      .notNull()
      .references(() => examSlots.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.offerId, t.slotId] }), index("swap_offer_targets_slot_idx").on(t.slotId)],
);

/** Globální nastavení aplikace (klíč → hodnota), např. vzhled. */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Exam = typeof exams.$inferSelect;
export type ExamSlot = typeof examSlots.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type ExamInvite = typeof examInvites.$inferSelect;
