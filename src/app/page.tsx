import Link from "next/link";
import { redirect } from "next/navigation";
import { RegistrationBadge } from "@/components/registration-badge";
import { Badge, ButtonLink, Card } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { appName } from "@/lib/config";
import { getStudentDashboard } from "@/lib/exams";
import { formatDateLong, formatTime } from "@/lib/time";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="flex flex-col items-center py-24 text-center">
        <h1 className="text-3xl font-bold tracking-tight">{appName()}</h1>
        <ButtonLink href="/login" size="lg" className="mt-8">
          Přihlásit se
        </ButtonLink>
      </div>
    );
  }

  // Admin nemá žákovský přehled – jde rovnou do administrace.
  if (user.role === "admin") redirect("/admin");

  const { myBookings, available } = await getStudentDashboard(user);
  const now = new Date();
  const upcoming = myBookings.filter((b) => b.status === "active" && b.endsAt > now).reverse();
  const history = myBookings.filter((b) => b.status !== "active" || b.endsAt <= now);
  const bookedExamIds = new Set(upcoming.map((b) => b.examId));
  const toBook = available.filter((e) => !bookedExamIds.has(e.id));

  return (
    <div className="space-y-10">
      {!user.name ? (
        <p className="text-sm text-zinc-600">
          <Link href="/profile" className="font-medium text-zinc-900 underline">
            Doplňte své jméno
          </Link>
          , ať vás vyučující pozná.
        </p>
      ) : null}

      <section>
        <h2 className="mb-3 text-sm font-medium text-zinc-500">Moje termíny</h2>
        {upcoming.length === 0 ? (
          <p className="text-sm text-zinc-400">Žádné.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {upcoming.map((b) => (
              <Link key={b.id} href={`/e/${b.examId}`}>
                <Card className="h-full transition hover:ring-zinc-300">
                  <p className="font-semibold">{b.examTitle}</p>
                  <p className="mt-1 text-sm text-zinc-600 tabular">
                    {formatDateLong(b.startsAt)}, {formatTime(b.startsAt)}–{formatTime(b.endsAt)}
                    {b.location ? ` · ${b.location}` : ""}
                  </p>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      {toBook.length === 0 && upcoming.length > 0 ? null : (
        <section>
          <h2 className="mb-3 text-sm font-medium text-zinc-500">Zkoušky</h2>
          {toBook.length === 0 ? (
            <p className="text-sm text-zinc-400">Žádné.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {toBook.map((e) => (
                <Link key={e.id} href={`/e/${e.id}`}>
                  <Card className="flex h-full items-center justify-between gap-3 transition hover:ring-zinc-300">
                    <p className="font-semibold">{e.title}</p>
                    <RegistrationBadge exam={e} now={now} />
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {history.length > 0 ? (
        <section>
          <h2 className="mb-3 text-sm font-medium text-zinc-500">Historie</h2>
          <ul className="divide-y divide-zinc-100 rounded-xl bg-white ring-1 ring-zinc-200">
            {history.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div>
                  <Link href={`/e/${b.examId}`} className="font-medium hover:underline">
                    {b.examTitle}
                  </Link>
                  <span className="ml-2 text-zinc-500 tabular">
                    {formatDateLong(b.startsAt)}, {formatTime(b.startsAt)}
                  </span>
                </div>
                {b.status === "active" ? (
                  <Badge>Proběhlo</Badge>
                ) : b.cancelledBy === "moved" ? (
                  <Badge tone="blue">Přesunuto</Badge>
                ) : b.cancelledBy === "admin" ? (
                  <Badge tone="red">Zrušil vyučující</Badge>
                ) : (
                  <Badge tone="amber">Zrušeno</Badge>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
