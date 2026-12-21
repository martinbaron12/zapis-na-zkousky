import { buildIcs } from "@/lib/calendar";
import { appName, appUrl } from "@/lib/config";
import { getExam } from "@/lib/exams";
import { formatTime } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Kalendářová událost „otevření zápisu“ (odkaz z pozvánky – bez přihlášení). */
export async function GET(_req: Request, ctx: RouteContext<"/api/exams/[id]/opening.ics">) {
  const { id } = await ctx.params;
  const exam = await getExam(id);
  if (!exam || exam.status !== "published" || !exam.registrationOpensAt) {
    return new Response("Nenalezeno", { status: 404 });
  }
  const opens = exam.registrationOpensAt;
  const ics = buildIcs(
    {
      uid: `opening-${exam.id}@skusky`,
      title: `Otevření zápisu: ${exam.title}`,
      startsAt: opens,
      endsAt: new Date(opens.getTime() + 15 * 60_000),
      description: `Zápis na zkoušku „${exam.title}“ se otevírá v ${formatTime(opens)}.`,
      url: `${appUrl()}/e/${exam.id}`,
      alarmMinutesBefore: 10,
    },
    appName(),
  );
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="otevreni-zapisu.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
