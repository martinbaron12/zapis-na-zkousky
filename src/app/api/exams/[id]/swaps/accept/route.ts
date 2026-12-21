import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { notifySwapDone } from "@/lib/notify";
import { isSameOrigin } from "@/lib/request";
import { acceptSwapOffer } from "@/lib/swaps";

export const dynamic = "force-dynamic";

/** Přijetí nabídky výměny. Tělo: { offerId: string } */
export async function POST(req: Request, ctx: RouteContext<"/api/exams/[id]/swaps/accept">) {
  if (!isSameOrigin(req)) return Response.json({ ok: false, message: "Neplatný původ požadavku." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, message: "Přihlášení vypršelo – přihlaste se znovu." }, { status: 401 });
  const { id } = await ctx.params;
  let offerId: unknown;
  try {
    offerId = ((await req.json()) as { offerId?: unknown }).offerId;
  } catch {
    offerId = null;
  }
  if (typeof offerId !== "string") return Response.json({ ok: false, message: "Neplatný požadavek." }, { status: 400 });
  const result = await acceptSwapOffer({ userId: user.id, examId: id, offerId });
  if (result.ok) {
    const ids: [string, string] = [result.offererBookingId, result.acceptorBookingId];
    after(() => notifySwapDone({ bookingIds: ids }));
  }
  return Response.json(result, { status: result.ok ? 200 : 409 });
}
