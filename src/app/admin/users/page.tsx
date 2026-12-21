import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, ilike, or, sql } from "drizzle-orm";
import { Badge, Card, Input } from "@/components/ui";
import { db } from "@/db";
import { bookings, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { adminEmails } from "@/lib/config";
import { formatDateTimeCompact } from "@/lib/time";

export const metadata: Metadata = { title: "Uživatelé" };

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const admins = adminEmails();

  const bookingCounts = db
    .select({ userId: bookings.userId, n: sql<number>`count(*)::int`.as("n") })
    .from(bookings)
    .where(eq(bookings.status, "active"))
    .groupBy(bookings.userId)
    .as("bc");

  const pattern = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      lastLoginAt: users.lastLoginAt,
      bookings: sql<number>`coalesce(${bookingCounts.n}, 0)`,
    })
    .from(users)
    .leftJoin(bookingCounts, eq(bookingCounts.userId, users.id))
    .where(q ? or(ilike(users.email, pattern), ilike(users.name, pattern)) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(300);

  return (
    <div>
      <Link href="/admin" className="text-sm text-zinc-500 hover:text-zinc-900">← Zkoušky</Link>
      <h1 className="mb-6 mt-3 text-2xl font-bold tracking-tight">Uživatelé</h1>
      <form className="mb-4 flex max-w-md gap-2">
        <Input name="q" defaultValue={q} placeholder="Hledat e-mail nebo jméno" aria-label="Hledat" />
        <button className="rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white">Hledat</button>
      </form>
      <Card className="overflow-x-auto p-0 sm:p-0">
        <table className="w-full min-w-[34rem] text-sm">
          <thead className="border-b border-zinc-100 text-left text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-5 py-2.5 font-medium">Uživatel</th>
              <th className="px-2 py-2.5 font-medium">Role</th>
              <th className="px-2 py-2.5 font-medium">Termíny</th>
              <th className="px-5 py-2.5 font-medium">Poslední přihlášení</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-50">
            {rows.map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-2">
                  <div className="font-medium">{u.name || "—"}</div>
                  <div className="text-xs text-zinc-500">{u.email}</div>
                </td>
                <td className="px-2 py-2">{admins.includes(u.email) ? <Badge tone="indigo">Admin</Badge> : <Badge>Student</Badge>}</td>
                <td className="px-2 py-2 tabular">{u.bookings}</td>
                <td className="px-5 py-2 text-xs text-zinc-500 tabular">{u.lastLoginAt ? formatDateTimeCompact(u.lastLoginAt) : "nikdy"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="mt-3 text-xs text-zinc-500">Admini se nastavují jen proměnnou ADMIN_EMAILS.</p>
    </div>
  );
}
