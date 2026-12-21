import { getCurrentUser } from "@/lib/auth";
import { cancelOwnBooking } from "@/lib/booking";
import { isSameOrigin } from "@/lib/request";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: RouteContext<"/api/exams/[id]/cancel">) {
  if (!isSameOrigin(req)) return Response.json({ ok: false, message: "Neplatný původ požadavku." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, message: "Přihlášení vypršelo – přihlaste se znovu." }, { status: 401 });
  const { id } = await ctx.params;
  const result = await cancelOwnBooking({ userId: user.id, examId: id });
  return Response.json(result, { status: result.ok ? 200 : 409, headers: { "Cache-Control": "no-store" } });
}
