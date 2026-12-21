import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { notifySwapOffer } from "@/lib/notify";
import { isSameOrigin } from "@/lib/request";
import { createSwapOffer } from "@/lib/swaps";

export const dynamic = "force-dynamic";

/** Vytvoření nabídky výměny. Tělo: { targetSlotIds: string[] } */
export async function POST(req: Request, ctx: RouteContext<"/api/exams/[id]/swaps">) {
  if (!isSameOrigin(req)) return Response.json({ ok: false, message: "Neplatný původ požadavku." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, message: "Přihlášení vypršelo – přihlaste se znovu." }, { status: 401 });
  const { id } = await ctx.params;
  let targetSlotIds: unknown;
  try {
    targetSlotIds = ((await req.json()) as { targetSlotIds?: unknown }).targetSlotIds;
  } catch {
    targetSlotIds = null;
  }
  if (!Array.isArray(targetSlotIds) || !targetSlotIds.every((v) => typeof v === "string")) {
    return Response.json({ ok: false, message: "Neplatný požadavek." }, { status: 400 });
  }
  const result = await createSwapOffer({ userId: user.id, examId: id, targetSlotIds });
  if (result.ok) {
    const { fromSlotId, targetSlotIds: targets } = result;
    after(() => notifySwapOffer({ examId: id, offererUserId: user.id, fromSlotId, targetSlotIds: targets }));
  }
  return Response.json(result, { status: result.ok ? 200 : 409 });
}
