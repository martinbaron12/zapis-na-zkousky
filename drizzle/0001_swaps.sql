CREATE TABLE "swap_offer_targets" (
	"offer_id" uuid NOT NULL,
	"slot_id" uuid NOT NULL,
	CONSTRAINT "swap_offer_targets_offer_id_slot_id_pk" PRIMARY KEY("offer_id","slot_id")
);
--> statement-breakpoint
CREATE TABLE "swap_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"from_slot_id" uuid NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by_user_id" uuid,
	"to_slot_id" uuid
);
--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "allow_swaps" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "swap_offer_targets" ADD CONSTRAINT "swap_offer_targets_offer_id_swap_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."swap_offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swap_offer_targets" ADD CONSTRAINT "swap_offer_targets_slot_id_exam_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."exam_slots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swap_offers" ADD CONSTRAINT "swap_offers_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swap_offers" ADD CONSTRAINT "swap_offers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swap_offers" ADD CONSTRAINT "swap_offers_from_slot_id_exam_slots_id_fk" FOREIGN KEY ("from_slot_id") REFERENCES "public"."exam_slots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swap_offers" ADD CONSTRAINT "swap_offers_accepted_by_user_id_users_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swap_offers" ADD CONSTRAINT "swap_offers_to_slot_id_exam_slots_id_fk" FOREIGN KEY ("to_slot_id") REFERENCES "public"."exam_slots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "swap_offer_targets_slot_idx" ON "swap_offer_targets" USING btree ("slot_id");--> statement-breakpoint
CREATE UNIQUE INDEX "swap_offers_one_open_uq" ON "swap_offers" USING btree ("exam_id","user_id") WHERE "swap_offers"."status" = 'open';--> statement-breakpoint
CREATE INDEX "swap_offers_exam_status_idx" ON "swap_offers" USING btree ("exam_id","status");