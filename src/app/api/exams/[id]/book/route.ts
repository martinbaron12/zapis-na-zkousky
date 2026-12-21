import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { bookSlot } from "@/lib/booking";
import { notifyBookingConfirmed } from "@/lib/notify";
import { isSameOrigin } from "@/lib/request";

export const dynamic = "force-dynamic";

const statusFor: Record<string, number> = {
  not_found: 404,
  forbidden: 403,
  not_open: 409,
  closed: 409,
  slot_full: 409,
  slot_past: 409,
  already_booked: 409,
  conflict: 409,
};

export async function POST(req: Request, ctx: RouteContext<"/api/exams/[id]/book">) {
  if (!isSameOrigin(req)) return Response.json({ ok: false, code: "forbidden", message: "Neplatný původ požadavku." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ ok: false, code: "unauthorized", message: "Přihlášení vypršelo – přihlaste se znovu." }, { status: 401 });
  }
  const { id } = await ctx.params;
  let slotId: unknown;
  try {
    slotId = ((await req.json()) as { slotId?: unknown }).slotId;
  } catch {
    return Response.json({ ok: false, code: "bad_request", message: "Neplatný požadavek." }, { status: 400 });
  }
  if (typeof slotId !== "string") {
    return Response.json({ ok: false, code: "bad_request", message: "Neplatný požadavek." }, { status: 400 });
  }

  const result = await bookSlot({ userId: user.id, email: user.email, examId: id, slotId });
  if (result.ok && !result.unchanged) {
    const { bookingId, moved } = result;
    after(() => notifyBookingConfirmed(bookingId, moved));
  }
  return Response.json(
    { ...result, serverNow: Date.now() },
    { status: result.ok ? 200 : (statusFor[result.code] ?? 400), headers: { "Cache-Control": "no-store" } },
  );
}
