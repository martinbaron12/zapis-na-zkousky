"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { buttonClass } from "@/components/ui";

type Request = {
  message: string;
  confirmText: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
};

let current: Request | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Potvrzovací okno místo window.confirm. Vrací true po potvrzení. */
export function confirmDialog(
  message: string,
  options: { confirmText?: string; danger?: boolean } = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    current?.resolve(false);
    current = { message, confirmText: options.confirmText ?? "Potvrdit", danger: options.danger ?? false, resolve };
    emit();
  });
}

function settle(ok: boolean) {
  const req = current;
  current = null;
  emit();
  req?.resolve(ok);
}

/** Vložit jednou do layoutu. */
export function ConfirmHost() {
  const req = useSyncExternalStore(subscribe, () => current, () => null);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (req && !dialog.open) dialog.showModal();
    if (!req && dialog.open) dialog.close();
  }, [req]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-dialog-message"
      onCancel={(e) => {
        e.preventDefault();
        settle(false);
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) settle(false);
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl bg-white p-0 text-zinc-900 shadow-xl ring-1 ring-zinc-200 backdrop:bg-zinc-900/40"
    >
      {req ? (
        <div className="p-5">
          <p id="confirm-dialog-message" className="text-base">{req.message}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={buttonClass("secondary")} onClick={() => settle(false)}>
              Zpět
            </button>
            <button
              type="button"
              autoFocus
              className={buttonClass(req.danger ? "danger" : "primary")}
              onClick={() => settle(true)}
            >
              {req.confirmText}
            </button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
