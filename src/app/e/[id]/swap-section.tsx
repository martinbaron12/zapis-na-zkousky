"use client";

import { confirmDialog } from "@/components/confirm-dialog";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Spinner } from "@/components/form-controls";
import { Alert, Button, Card, cx } from "@/components/ui";

export interface SwapSlotOption {
  id: string;
  dayLabel: string;
  label: string;
}

interface Props {
  examId: string;
  /** Popisky všech termínů zkoušky (id → „pondělí 12. ledna 2026, 08:00–08:15“). */
  slotLabels: Record<string, string>;
  mySlotId: string | null;
  myOffer: { fromSlotId: string; targetSlotIds: string[] } | null;
  incoming: { id: string; fromSlotId: string }[];
  /** Obsazené budoucí termíny (kromě mého), o které lze žádat. */
  options: SwapSlotOption[];
}

async function post(url: string, body?: unknown) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    return ((await res.json().catch(() => null)) as { ok: boolean; message?: string } | null) ?? { ok: false, message: "Server neodpověděl." };
  } catch {
    return { ok: false, message: "Chyba sítě. Zkuste to znovu." };
  }
}

export function SwapSection({ examId, slotLabels, mySlotId, myOffer, incoming, options }: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  const run = async (key: string, url: string, body: unknown, success: string) => {
    setBusy(key);
    setMessage(null);
    const result = await post(url, body);
    setBusy(null);
    if (result.ok) {
      setMessage({ tone: "green", text: success });
      setSelected([]);
      router.refresh();
    } else {
      setMessage({ tone: "red", text: result.message ?? "Nepodařilo se." });
      router.refresh();
    }
  };

  const days = options.reduce<{ day: string; items: SwapSlotOption[] }[]>((acc, o) => {
    const last = acc.at(-1);
    if (last && last.day === o.dayLabel) last.items.push(o);
    else acc.push({ day: o.dayLabel, items: [o] });
    return acc;
  }, []);

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium text-zinc-500">Burza termínů</h2>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}

      {incoming.map((offer) => (
        <Card key={offer.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <p className="text-sm">
            Někdo nabízí <strong>{slotLabels[offer.fromSlotId]}</strong> za váš termín.
          </p>
          <Button
            variant="success"
            size="sm"
            disabled={busy !== null}
            onClick={async () => {
              if (!(await confirmDialog(`Vyměnit váš termín za ${slotLabels[offer.fromSlotId]}?`, { confirmText: "Vyměnit" }))) return;
              void run(offer.id, `/api/exams/${examId}/swaps/accept`, { offerId: offer.id }, "Termín vyměněn. Potvrzení přijde e-mailem.");
            }}
          >
            {busy === offer.id ? <Spinner /> : null}
            Přijmout výměnu
          </Button>
        </Card>
      ))}

      {myOffer ? (
        <Card key="my-offer" className="p-4 sm:p-4">
          <p className="text-sm">
            Nabízíte svůj termín za:{" "}
            <strong>{myOffer.targetSlotIds.map((id) => slotLabels[id]).filter(Boolean).join("; ")}</strong>
          </p>
          <p className="mt-1 text-xs text-zinc-500">Jakmile některý z nich výměnu potvrdí, termíny se prohodí.</p>
          <Button
            variant="dangerGhost"
            size="sm"
            className="mt-2 -ml-3"
            disabled={busy !== null}
            onClick={() => run("cancel", `/api/exams/${examId}/swaps/cancel`, undefined, "Nabídka zrušena.")}
          >
            {busy === "cancel" ? <Spinner /> : null}
            Zrušit nabídku
          </Button>
        </Card>
      ) : mySlotId ? (
        options.length === 0 ? (
          <p className="text-sm text-zinc-400">Žádné obsazené termíny k výměně.</p>
        ) : (
          <Card key="new-offer" className="p-4 sm:p-4">
            <p className="mb-3 text-sm">Chcete jiný termín? Vyberte obsazené termíny, za které byste ten svůj vyměnili:</p>
            <div className="space-y-3">
              {days.map((d) => (
                <div key={d.day}>
                  <p className="mb-1.5 text-xs text-zinc-500 first-letter:uppercase">{d.day}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {d.items.map((o) => {
                      const on = selected.includes(o.id);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setSelected((s) => (on ? s.filter((x) => x !== o.id) : [...s, o.id]))}
                          className={cx(
                            "rounded-md px-2.5 py-1 text-sm tabular ring-1 ring-inset transition",
                            on ? "bg-zinc-900 text-white ring-zinc-900" : "bg-white text-zinc-700 ring-zinc-300 hover:bg-zinc-50",
                          )}
                        >
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <Button
              size="sm"
              className="mt-4"
              disabled={busy !== null || selected.length === 0}
              onClick={() =>
                run("create", `/api/exams/${examId}/swaps`, { targetSlotIds: selected }, "Nabídka zveřejněna. Držitelé termínů dostali e-mail.")
              }
            >
              {busy === "create" ? <Spinner /> : null}
              Nabídnout výměnu{selected.length ? ` (${selected.length})` : ""}
            </Button>
          </Card>
        )
      ) : null}
    </section>
  );
}
