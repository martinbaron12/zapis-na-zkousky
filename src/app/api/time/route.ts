export const dynamic = "force-dynamic";

/** Serverový čas – klient si podle něj synchronizuje odpočet. */
export function GET() {
  return Response.json({ now: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
