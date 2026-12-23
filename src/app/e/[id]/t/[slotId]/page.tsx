import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { Card } from "@/components/ui";
import { db } from "@/db";
import { examSlots, exams } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { bookSlot } from "@/lib/booking";
import { isUuid } from "@/lib/ids";
import { notifyBookingConfirmed } from "@/lib/notify";
import { formatDateLong, formatDateTime, formatTime, nowMs } from "@/lib/time";
import { OpeningClock } from "./opening-clock";

export const metadata: Metadata = { title: "Zápis na termín" };

/**
 * Zápis přes odkaz: každé načtení (i obnovení stránky) zkusí termín zapsat.
 * Před otevřením zápisu vrátí chybu, po otevření zapíše a přesměruje na zkoušku.
 */
export default async function SlotLinkPage({ params }: PageProps<"/e/[id]/t/[slotId]">) {
  const { id, slotId } = await params;
  const self = `/e/${id}/t/${slotId}`;
  const user = await requireUser(self);

  const result = await bookSlot({ userId: user.id, email: user.email, examId: id, slotId });
  if (result.ok) {
    if (!result.unchanged) {
      const { bookingId, moved } = result;
      after(() => notifyBookingConfirmed(bookingId, moved));
    }
    redirect(`/e/${id}`);
  }

  const [info] =
    isUuid(id) && isUuid(slotId)
      ? await db
          .select({ title: exams.title, opensAt: exams.registrationOpensAt, startsAt: examSlots.startsAt, endsAt: examSlots.endsAt })
          .from(examSlots)
          .innerJoin(exams, eq(exams.id, examSlots.examId))
          .where(and(eq(examSlots.id, slotId), eq(examSlots.examId, id)))
          .limit(1)
      : [];

  const notOpen = result.code === "not_open";

  return (
    <div className="mx-auto max-w-md">
      <Card>
        {info ? (
          <>
            <h1 className="text-xl font-bold tracking-tight">{info.title}</h1>
            <p className="mt-1 text-sm text-zinc-600 first-letter:uppercase">
              {formatDateLong(info.startsAt)}, {formatTime(info.startsAt)}–{formatTime(info.endsAt)}
            </p>
          </>
        ) : null}
        <p role="alert" className="mt-4 font-semibold text-red-700">{result.message}</p>
        {notOpen ? (
          <p className="mt-1 text-sm text-zinc-600">
            {info?.opensAt ? `Otevře se ${formatDateTime(info.opensAt)}. ` : null}
            Pak tuto stránku obnovte a termín se zapíše.
          </p>
        ) : null}
        {notOpen ? <OpeningClock opensAt={info?.opensAt?.getTime() ?? null} serverNow={nowMs()} /> : null}
        <div className="mt-6 flex flex-wrap gap-2">
          {notOpen ? (
            <a
              href={self}
              className="inline-flex h-10 items-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Obnovit
            </a>
          ) : null}
          <Link
            href={`/e/${id}`}
            className="inline-flex h-10 items-center rounded-lg bg-white px-4 text-sm font-semibold text-zinc-800 ring-1 ring-inset ring-zinc-300 hover:bg-zinc-50"
          >
            Zpět na zkoušku
          </Link>
        </div>
      </Card>
    </div>
  );
}
