/** Odhad posunu hodin klienta vůči serveru (ms). Více vzorků, bereme ten s nejkratším RTT. */
export async function measureOffset(): Promise<{ offset: number; rtt: number } | null> {
  let best: { offset: number; rtt: number } | null = null;
  for (let i = 0; i < 4; i++) {
    try {
      const t0 = performance.now();
      const d0 = Date.now();
      const res = await fetch(`/api/time?_=${d0}`, { cache: "no-store" });
      const { now } = (await res.json()) as { now: number };
      const rtt = performance.now() - t0;
      const offset = now - (d0 + rtt / 2);
      if (!best || rtt < best.rtt) best = { offset, rtt };
    } catch {
      // ignorujeme – zkusíme další vzorek
    }
  }
  return best;
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return d > 0 ? `${d} d ${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(h)}:${pad(m)}:${pad(s)}`;
}
