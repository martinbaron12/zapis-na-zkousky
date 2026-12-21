import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { canBookExam, canViewExam, getActiveBooking, getExam, getSlotsWithCounts, slotLayoutKey } from "@/lib/exams";
import { dayKey, formatDateLong, formatDateTime, formatTime, nowMs } from "@/lib/time";
import { getSwapView } from "@/lib/swaps";
import { ExamBooking, type DayView } from "./exam-booking";
import { SwapSection, type SwapSlotOption } from "./swap-section";

export async function generateMetadata({ params }: PageProps<"/e/[id]">): Promise<Metadata> {
  const { id } = await params;
  const exam = await getExam(id);
  return { title: exam && exam.status !== "draft" ? exam.title : "Zkouška" };
}

export default async function ExamPage({ params }: PageProps<"/e/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/e/${id}`);
  const exam = await getExam(id);
  if (!exam) notFound();

  if (!(await canViewExam(exam, user))) {
    return (
      <div className="mx-auto max-w-sm pt-10">
        <h1 className="text-xl font-bold">Nemáte přístup</h1>
        <p className="mt-2 text-sm text-zinc-600">
          {exam.status === "draft" ? "Zkouška zatím není zveřejněna." : <>E-mail <strong>{user.email}</strong> není mezi pozvanými.</>}
        </p>
        <Link href="/" className="mt-6 inline-block text-sm text-zinc-500 hover:text-zinc-900">← Zpět</Link>
      </div>
    );
  }

  const [slots, mine, canBook] = await Promise.all([
    getSlotsWithCounts(exam.id),
    getActiveBooking(exam.id, user.id),
    canBookExam(exam, user),
  ]);

  const days: DayView[] = [];
  for (const s of slots) {
    const key = dayKey(s.startsAt);
    let day = days.at(-1);
    if (!day || day.key !== key) {
      day = { key, label: formatDateLong(s.startsAt), slots: [] };
      days.push(day);
    }
    day.slots.push({
      id: s.id,
      label: `${formatTime(s.startsAt)}–${formatTime(s.endsAt)}`,
      startsAt: s.startsAt.getTime(),
      endsAt: s.endsAt.getTime(),
      capacity: s.capacity,
      booked: s.booked,
    });
  }
  const slotLabels = Object.fromEntries(
    slots.map((s) => [s.id, `${formatDateLong(s.startsAt)}, ${formatTime(s.startsAt)}–${formatTime(s.endsAt)}`]),
  );
  const layoutKey = slotLayoutKey(slots);

  // Burza termínů: jen pro studenty s budoucím termínem (nebo s nabídkou pro ně).
  const now = new Date();
  const mySlot = mine && mine.startsAt > now ? mine : null;
  const swapsOn = exam.allowSwaps && exam.status === "published";
  const swap = swapsOn ? await getSwapView(exam.id, user.id, mySlot?.slotId ?? null) : null;
  const swapOptions: SwapSlotOption[] = mySlot
    ? slots
        .filter((s) => s.id !== mySlot.slotId && s.booked > 0 && s.startsAt > now)
        .map((s) => ({ id: s.id, dayLabel: formatDateLong(s.startsAt), label: `${formatTime(s.startsAt)}–${formatTime(s.endsAt)}` }))
    : [];
  const showSwaps = Boolean(swap && mySlot);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{exam.title}</h1>
        <p className="mt-2 text-sm text-zinc-500">
          {[
            exam.location,
            exam.registrationOpensAt ? `zápis od ${formatDateTime(exam.registrationOpensAt)}` : null,
            exam.registrationClosesAt ? `do ${formatDateTime(exam.registrationClosesAt)}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {exam.description ? <p className="mt-3 max-w-2xl whitespace-pre-line text-sm text-zinc-700">{exam.description}</p> : null}
        {user.role === "admin" && !canBook ? (
          <p className="mt-3 text-sm text-amber-700">
            Náhled admina (nejste mezi pozvanými). <Link href={`/admin/exams/${exam.id}`} className="underline">Spravovat</Link>
          </p>
        ) : null}
      </div>

      <ExamBooking
        key={layoutKey}
        examId={exam.id}
        examTitle={exam.title}
        location={exam.location}
        appUrl={appUrl()}
        status={exam.status}
        opensAt={exam.registrationOpensAt?.getTime() ?? null}
        closesAt={exam.registrationClosesAt?.getTime() ?? null}
        serverNow={nowMs()}
        allowSelfCancel={exam.allowSelfCancel}
        canBook={canBook}
        days={days}
        layoutKey={layoutKey}
        slotLabels={slotLabels}
        myBooking={mine ? { id: mine.id, slotId: mine.slotId } : null}
      />

      {showSwaps && swap ? (
        <SwapSection
          examId={exam.id}
          slotLabels={slotLabels}
          mySlotId={mySlot?.slotId ?? null}
          myOffer={swap.myOffer}
          incoming={swap.incoming}
          options={swapOptions}
        />
      ) : null}
    </div>
  );
}
