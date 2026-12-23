"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Spinner } from "@/components/form-controls";
import { Alert, Button, Card, buttonClass, cx } from "@/components/ui";
import { googleCalendarUrl } from "@/lib/calendar";
import { formatCountdown, measureOffset } from "@/lib/client-clock";
import { confirmDialog } from "@/components/confirm-dialog";
import { registrationState, type RegistrationState } from "@/lib/registration";

export interface SlotView {
  id: string;
  label: string;
  startsAt: number;
  endsAt: number;
  capacity: number;
  booked: number;
}

export interface DayView {
  key: string;
  label: string;
  slots: SlotView[];
}

interface Props {
  examId: string;
  examTitle: string;
  location: string | null;
  appUrl: string;
  status: "draft" | "published" | "archived";
  opensAt: number | null;
  closesAt: number | null;
  serverNow: number;
  allowSelfCancel: boolean;
  canBook: boolean;
  days: DayView[];
  layoutKey: string;
  slotLabels: Record<string, string>;
  myBooking: { id: string; slotId: string } | null;
}

interface LiveData {
  now: number;
  status: Props["status"];
  opensAt: number | null;
  closesAt: number | null;
  allowSelfCancel: boolean;
  layoutKey: string;
  slots: [string, number, number][];
  myBooking: { id: string; slotId: string } | null;
}

type Message = { tone: "green" | "red" | "amber" | "blue"; text: string; loginLink?: boolean } | null;

function Countdown({ target, offset }: { target: number; offset: number }) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = Date.now() + offset;
      setNow(current);
      const remaining = target - current;
      // Těsně před startem tikáme rychle, jinak jednou za sekundu (zarovnáno na celou sekundu).
      const delay = remaining < 120_000 ? 100 : 1000 - (current % 1000) + 5;
      timer = setTimeout(tick, delay);
    };
    tick();
    return () => clearTimeout(timer);
  }, [target, offset]);
  const remaining = target - now;
  return (
    <span className={cx("tabular font-mono", remaining < 10_000 && "text-red-600")}>{formatCountdown(remaining)}</span>
  );
}

const subscribeNoop = () => () => {};

/** false během SSR a hydratace, true po načtení JS v prohlížeči. */
function useIsClient() {
  return useSyncExternalStore(subscribeNoop, () => true, () => false);
}

function computeState(win: { status: Props["status"]; opensAt: number | null; closesAt: number | null }, now: number) {
  return registrationState(
    {
      status: win.status,
      registrationOpensAt: win.opensAt ? new Date(win.opensAt) : null,
      registrationClosesAt: win.closesAt ? new Date(win.closesAt) : null,
    },
    new Date(now),
  );
}

/**
 * Pozn.: rodič renderuje komponentu s key={layoutKey}, takže při změně termínů
 * (router.refresh) se komponenta znovu připojí s čerstvými props.
 */
export function ExamBooking(props: Props) {
  const router = useRouter();
  const { examId } = props;
  const mounted = useIsClient();

  const [offset, setOffset] = useState(0);
  const [syncRtt, setSyncRtt] = useState<number | null>(null);
  const [now, setNow] = useState(props.serverNow);

  const [win, setWin] = useState({
    status: props.status,
    opensAt: props.opensAt,
    closesAt: props.closesAt,
    allowSelfCancel: props.allowSelfCancel,
  });
  const [counts, setCounts] = useState<Record<string, { booked: number; capacity: number }>>({});
  const [myBooking, setMyBooking] = useState(props.myBooking);
  // Nové props po router.refresh() (např. po výměně na burze) mají přednost.
  const [prevPropBooking, setPrevPropBooking] = useState(props.myBooking);
  if (props.myBooking?.id !== prevPropBooking?.id || props.myBooking?.slotId !== prevPropBooking?.slotId) {
    setPrevPropBooking(props.myBooking);
    setMyBooking(props.myBooking);
  }
  const [pendingSlot, setPendingSlot] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const offsetRef = useRef<number | null>(null);
  const winRef = useRef(win);
  useEffect(() => {
    winRef.current = win;
  }, [win]);

  const serverNow = useCallback(() => Date.now() + (offsetRef.current ?? 0), []);

  const sync = useCallback(async () => {
    const result = await measureOffset();
    if (result) {
      offsetRef.current = result.offset;
      setOffset(result.offset);
      setSyncRtt(result.rtt);
      setNow(Date.now() + result.offset);
    }
  }, []);

  // Synchronizace hodin se serverem (hned a pak každých 5 minut).
  useEffect(() => {
    if (offsetRef.current === null) offsetRef.current = props.serverNow - Date.now();
    const first = setTimeout(sync, 0);
    const interval = setInterval(sync, 5 * 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
    // props.serverNow je jen počáteční odhad
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync]);

  const applyLive = useCallback(
    (data: LiveData) => {
      setWin({ status: data.status, opensAt: data.opensAt, closesAt: data.closesAt, allowSelfCancel: data.allowSelfCancel });
      const next: Record<string, { booked: number; capacity: number }> = {};
      for (const [id, booked, capacity] of data.slots) next[id] = { booked, capacity };
      setCounts(next);
      setMyBooking(data.myBooking);
      if (data.layoutKey !== props.layoutKey) router.refresh();
    },
    [router, props.layoutKey],
  );

  const inFlight = useRef(false);
  const fetchLive = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const res = await fetch(`/api/exams/${examId}/live`, { cache: "no-store" });
      if (res.status === 401) {
        setMessage({ tone: "amber", text: "Přihlášení vypršelo.", loginLink: true });
        return;
      }
      if (res.ok) applyLive((await res.json()) as LiveData);
    } catch {
      // chyba sítě – zkusíme v dalším cyklu
    } finally {
      inFlight.current = false;
    }
  }, [examId, applyLive]);

  const state: RegistrationState = computeState(win, now);

  // Hodiny: jednou za sekundu + přesně v okamžiku otevření/uzavření.
  useEffect(() => {
    const update = () => setNow(serverNow());
    const first = setTimeout(update, 0);
    const interval = setInterval(update, 1000);
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const boundary of [win.opensAt, win.closesAt]) {
      if (!boundary) continue;
      const ms = boundary - serverNow();
      if (ms > 0 && ms < 2 ** 31 - 1) timers.push(setTimeout(update, ms + 1));
    }
    return () => {
      clearTimeout(first);
      clearInterval(interval);
      timers.forEach(clearTimeout);
    };
  }, [win.opensAt, win.closesAt, offset, serverNow]);

  // Polling živých dat podle stavu.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const schedule = () => {
      if (cancelled) return;
      const w = winRef.current;
      const t = serverNow();
      const st = computeState(w, t);
      let delay: number;
      if (st === "open") {
        delay = 2500 + Math.random() * 1500;
      } else if (st === "scheduled" && w.opensAt) {
        const toOpen = w.opensAt - t;
        if (toOpen > 45_000) delay = Math.min(20_000, toOpen - 30_000);
        else if (toOpen > 12_000) delay = toOpen - 12_000 + Math.random() * 4000; // „zahřátí“ databáze před startem
        else delay = toOpen + 1500 + Math.random() * 2000; // chvíli po otevření
      } else {
        delay = 20_000;
      }
      timer = setTimeout(async () => {
        if (document.visibilityState === "visible") await fetchLive();
        schedule();
      }, Math.max(500, delay));
    };
    schedule();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void sync();
        void fetchLive().then(schedule);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchLive, sync, serverNow, win.opensAt, win.closesAt, win.status]);

  const slotState = (slot: SlotView) => {
    const c = counts[slot.id];
    return { booked: c?.booked ?? slot.booked, capacity: c?.capacity ?? slot.capacity };
  };

  const book = async (slot: SlotView) => {
    if (pendingSlot) return;
    if (myBooking && myBooking.slotId !== slot.id) {
      if (!win.allowSelfCancel) return;
      if (!(await confirmDialog(`Přesunout termín na ${props.slotLabels[slot.id] ?? slot.label}?`, { confirmText: "Přesunout" }))) return;
    }
    setPendingSlot(slot.id);
    setMessage(null);
    try {
      const res = await fetch(`/api/exams/${examId}/book`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId: slot.id }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: true; bookingId: string; slotId: string; moved: boolean; unchanged: boolean }
        | { ok: false; code: string; message: string }
        | null;
      if (!data) {
        setMessage({ tone: "red", text: "Server neodpověděl. Zkuste to znovu." });
      } else if (data.ok) {
        const previous = myBooking?.slotId;
        setMyBooking({ id: data.bookingId, slotId: data.slotId });
        setCounts((prev) => {
          const next = { ...prev };
          if (!data.unchanged) {
            const s = slotState(slot);
            next[slot.id] = { booked: s.booked + 1, capacity: s.capacity };
            if (previous && previous !== slot.id) {
              const old = props.days.flatMap((d) => d.slots).find((x) => x.id === previous);
              if (old) {
                const o = slotState(old);
                next[previous] = { booked: Math.max(0, o.booked - 1), capacity: o.capacity };
              }
            }
          }
          return next;
        });
        setMessage({
          tone: "green",
          text: data.moved ? "Termín změněn." : data.unchanged ? "Tento termín už máte." : "Hotovo, termín je váš.",
        });
        window.scrollTo({ top: 0, behavior: "smooth" });
        if (!data.unchanged) router.refresh(); // aktualizuje burzu termínů
      } else {
        if (data.code === "unauthorized") setMessage({ tone: "amber", text: data.message, loginLink: true });
        else setMessage({ tone: data.code === "slot_full" ? "amber" : "red", text: data.message });
        if (data.code === "slot_full") {
          const s = slotState(slot);
          setCounts((prev) => ({ ...prev, [slot.id]: { booked: Math.max(s.booked, s.capacity), capacity: s.capacity } }));
        }
        if (data.code === "not_open") void sync();
      }
    } catch {
      setMessage({ tone: "red", text: "Chyba sítě. Zkuste to znovu." });
    } finally {
      setPendingSlot(null);
      void fetchLive();
    }
  };

  const cancel = async () => {
    if (!(await confirmDialog("Opravdu zrušit termín?", { confirmText: "Zrušit termín", danger: true }))) return;
    setCancelling(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/exams/${examId}/cancel`, { method: "POST" });
      const data = (await res.json().catch(() => null)) as { ok: boolean; message?: string } | null;
      if (data?.ok) {
        setMyBooking(null);
        setMessage({ tone: "blue", text: "Termín zrušen." });
        router.refresh();
      } else {
        setMessage({ tone: "red", text: data?.message ?? "Zrušení se nepodařilo." });
      }
    } catch {
      setMessage({ tone: "red", text: "Chyba sítě. Zkuste to znovu." });
    } finally {
      setCancelling(false);
      void fetchLive();
    }
  };

  const allSlots = useMemo(() => props.days.flatMap((d) => d.slots), [props.days]);
  const mySlot = myBooking ? allSlots.find((s) => s.id === myBooking.slotId) : undefined;
  const canChange = win.allowSelfCancel && state === "open" && (!mySlot || mySlot.startsAt > now);
  const totalFree = allSlots.reduce((acc, s) => {
    if (s.startsAt <= now) return acc;
    const st = slotState(s);
    return acc + Math.max(0, st.capacity - st.booked);
  }, 0);

  const renderSlot = (day: DayView, slot: SlotView, view: SlotView_) => {
    const { booked, capacity } = slotState(slot);
    const isMine = myBooking?.slotId === slot.id;
    const past = slot.startsAt <= now;
    const full = booked >= capacity;
    const free = Math.max(0, capacity - booked);
    const blockedByOwn = Boolean(myBooking) && !isMine && !win.allowSelfCancel;
    const disabled =
      !mounted || isMine || past || full || state !== "open" || !props.canBook || pendingSlot !== null || blockedByOwn ||
      (Boolean(mySlot) && mySlot!.startsAt <= now);
    const statusText = isMine ? "Váš" : past ? "Proběhl" : full ? "Obsazeno" : capacity > 1 ? `Volno ${free}/${capacity}` : "Volno";
    const shape = slotShape[view];
    const body = (
      <>
        <span className={shape.label}>{slot.label}</span>
        {shape.status ? (
          <span className={cx(shape.status, isMine && "text-emerald-50")}>
            {pendingSlot === slot.id ? <Spinner className="size-3.5" /> : statusText}
          </span>
        ) : pendingSlot === slot.id ? (
          <Spinner className="size-3.5" />
        ) : null}
      </>
    );
    const active = "bg-white text-zinc-900 ring-brand-200 hover:bg-brand-50 hover:ring-brand-500 shadow-sm";

    // Před otevřením zápisu vede termín na odkaz, který zápis zkusí
    // při každém načtení – stačí ho obnovit ve chvíli otevření.
    if ((state === "scheduled" || state === "unscheduled") && props.canBook && !isMine && !past && !full && !blockedByOwn) {
      return (
        <a
          key={slot.id}
          href={`/e/${examId}/t/${slot.id}`}
          aria-label={`${day.label} ${slot.label}, volno ${free}`}
          className={cx("relative flex ring-1 ring-inset transition", shape.box, active)}
        >
          {body}
        </a>
      );
    }
    return (
      <button
        key={slot.id}
        type="button"
        disabled={disabled}
        onClick={() => book(slot)}
        aria-label={`${day.label} ${slot.label}${isMine ? ", váš termín" : full ? ", obsazeno" : `, volno ${free}`}`}
        className={cx(
          "relative flex ring-1 ring-inset transition",
          shape.box,
          isMine
            ? "bg-emerald-600 text-white ring-emerald-600"
            : past
              ? "bg-zinc-50 text-zinc-300 ring-zinc-100"
              : full
                ? "bg-zinc-100 text-zinc-400 ring-zinc-200 line-through decoration-zinc-300"
                : disabled
                  ? "bg-white text-zinc-500 ring-zinc-200"
                  : cx(active, "cursor-pointer active:scale-[0.98]"),
        )}
      >
        {body}
      </button>
    );
  };

  return (
    <div className="space-y-6">
      <div aria-live="polite" className="space-y-3">
        {message ? (
          <Alert tone={message.tone}>
            {message.text}{" "}
            {message.loginLink ? (
              <a href={`/login?next=${encodeURIComponent(`/e/${examId}`)}`} className="font-semibold underline">Přihlásit se</a>
            ) : null}
          </Alert>
        ) : null}
      </div>

      {mySlot && myBooking ? (
        <Card className="border-l-4 border-l-emerald-500">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-emerald-700">Váš termín</p>
              <p className="mt-1 text-xl font-bold text-zinc-900">{props.slotLabels[mySlot.id] ?? mySlot.label}</p>
              {props.location ? <p className="text-sm text-zinc-500">{props.location}</p> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                className={buttonClass("secondary", "sm")}
                target="_blank"
                rel="noopener noreferrer"
                href={googleCalendarUrl({
                  title: props.examTitle,
                  startsAt: new Date(mySlot.startsAt),
                  endsAt: new Date(mySlot.endsAt),
                  location: props.location,
                  url: `${props.appUrl}/e/${examId}`,
                })}
              >
                Google Kalendář
              </a>
              <a className={buttonClass("secondary", "sm")} href={`/api/bookings/${myBooking.id}/ics`}>
                .ics
              </a>
              {canChange ? (
                <Button variant="dangerGhost" size="sm" onClick={cancel} disabled={cancelling}>
                  {cancelling ? <Spinner /> : null}
                  Zrušit
                </Button>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}

      <StatusPanel
        state={state}
        mounted={mounted}
        opensAt={win.opensAt}
        offset={offset}
        syncRtt={syncRtt}
        canBook={props.canBook}
        totalFree={totalFree}
        hasBooking={Boolean(myBooking)}
      />

      {props.days.length === 0 ? (
        <Card>
          <p className="text-sm text-zinc-500">Termíny zatím nejsou vypsány.</p>
        </Card>
      ) : (
        <SlotViews days={props.days} renderSlot={renderSlot} />
      )}
    </div>
  );
}

function StatusPanel({
  state,
  mounted,
  opensAt,
  offset,
  syncRtt,
  canBook,
  totalFree,
  hasBooking,
}: {
  state: RegistrationState;
  mounted: boolean;
  opensAt: number | null;
  offset: number;
  syncRtt: number | null;
  canBook: boolean;
  totalFree: number;
  hasBooking: boolean;
}) {
  if (!canBook && !hasBooking) {
    return null;
  }
  if (state === "scheduled" && opensAt) {
    return (
      <Card className="bg-zinc-900 text-white ring-0">
        <p className="text-sm text-zinc-300">Zápis se otevře za</p>
        <p className="mt-1 text-4xl font-bold sm:text-6xl">
          {mounted ? <Countdown target={opensAt} offset={offset} /> : <span className="tabular font-mono">--:--:--</span>}
        </p>
        <p className="mt-3 text-xs text-zinc-400">
          Tlačítka se odemknou automaticky, stránku neobnovujte.
          {syncRtt !== null ? ` Čas synchronizován se serverem (±${Math.max(1, Math.round(syncRtt / 2))} ms).` : ""}
        </p>
      </Card>
    );
  }
  if (state === "open") {
    if (hasBooking) return null;
    return (
      <Alert tone="green">
        <strong>Zápis je otevřen.</strong> Vyberte termín.
        {mounted ? <span className="ml-2 tabular">Volných míst: {totalFree}</span> : null}
      </Alert>
    );
  }
  if (state === "unscheduled") {
    return <Alert tone="blue">Čas otevření zápisu zatím nebyl stanoven.</Alert>;
  }
  return <Alert tone="amber">Zápis je uzavřen.</Alert>;
}

type SlotView_ = "grid" | "list" | "week" | "compact";

const VIEWS: { id: SlotView_; label: string }[] = [
  { id: "grid", label: "Mřížka" },
  { id: "list", label: "Seznam" },
  { id: "week", label: "Kalendář" },
  { id: "compact", label: "Kompaktní" },
];

const slotShape: Record<SlotView_, { box: string; label: string; status: string | null }> = {
  grid: {
    box: "min-h-16 flex-col items-center justify-center rounded-xl px-2 py-2 text-center",
    label: "text-sm font-semibold tabular",
    status: "mt-0.5 text-xs",
  },
  list: {
    box: "w-full items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-left",
    label: "text-sm font-semibold tabular",
    status: "text-sm",
  },
  week: {
    box: "w-full flex-col items-center rounded-lg px-2 py-1.5 text-center",
    label: "text-sm font-semibold tabular",
    status: "text-xs",
  },
  compact: {
    box: "h-8 items-center justify-center gap-1 rounded-full px-3",
    label: "text-xs font-semibold tabular",
    status: null,
  },
};

const VIEW_KEY = "slot-view";
const viewListeners = new Set<() => void>();
const isView = (v: unknown): v is SlotView_ => VIEWS.some((x) => x.id === v);

function readView(): SlotView_ {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return isView(v) ? v : "grid";
  } catch {
    return "grid";
  }
}

function writeView(v: SlotView_) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    // soukromý režim apod. – volba platí jen do obnovení
  }
  viewListeners.forEach((l) => l());
}

function subscribeView(l: () => void) {
  viewListeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    viewListeners.delete(l);
    window.removeEventListener("storage", l);
  };
}

/** Termíny v různých zobrazeních; volba se pamatuje v prohlížeči. */
function SlotViews({
  days,
  renderSlot,
}: {
  days: DayView[];
  renderSlot: (day: DayView, slot: SlotView, view: SlotView_) => React.ReactNode;
}) {
  const view = useSyncExternalStore(subscribeView, readView, () => "grid" as const);

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <div role="radiogroup" aria-label="Zobrazení termínů" className="inline-flex rounded-lg bg-zinc-100 p-0.5 text-xs">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={view === v.id}
              onClick={() => writeView(v.id)}
              className={cx(
                "rounded-md px-2.5 py-1 font-medium transition",
                view === v.id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-900",
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {view === "week" ? (
        <div className="-mx-4 overflow-x-auto px-4 pb-2">
          <div className="grid auto-cols-[minmax(8.5rem,1fr)] grid-flow-col gap-3">
            {days.map((day) => (
              <section key={day.key} className="min-w-0">
                <h3 className="mb-2 border-b border-zinc-200 pb-1.5 text-xs font-semibold text-zinc-500 first-letter:uppercase">
                  {day.label}
                </h3>
                <div className="space-y-1.5">{day.slots.map((slot) => renderSlot(day, slot, "week"))}</div>
              </section>
            ))}
          </div>
        </div>
      ) : (
        <div className={view === "compact" ? "space-y-4" : "space-y-6"}>
          {days.map((day) => (
            <section key={day.key}>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">{day.label}</h3>
              <div
                className={
                  view === "list"
                    ? "max-w-xl space-y-1.5"
                    : view === "compact"
                      ? "flex flex-wrap gap-1.5"
                      : "grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
                }
              >
                {day.slots.map((slot) => renderSlot(day, slot, view))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
