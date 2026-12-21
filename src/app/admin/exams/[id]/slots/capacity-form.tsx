"use client";

import { useActionState } from "react";
import { updateSlotCapacityAction, type ActionState } from "@/actions/admin";

export function CapacityForm({ examId, slotId, capacity, min }: { examId: string; slotId: string; capacity: number; min: number }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(updateSlotCapacityAction, null);
  return (
    <form action={action} className="flex items-center gap-1.5">
      <input type="hidden" name="examId" value={examId} />
      <input type="hidden" name="slotId" value={slotId} />
      <input
        name="capacity"
        type="number"
        min={Math.max(1, min)}
        max={1000}
        defaultValue={capacity}
        aria-label="Kapacita"
        className="h-8 w-16 rounded-md border-0 px-2 text-sm ring-1 ring-inset ring-zinc-300 focus:ring-2 focus:ring-brand-600"
        onChange={(e) => {
          const form = e.currentTarget.form;
          if (form && e.currentTarget.value && Number(e.currentTarget.value) !== capacity) {
            form.dataset.dirty = "1";
          }
        }}
        onBlur={(e) => {
          const form = e.currentTarget.form;
          if (form?.dataset.dirty === "1") {
            delete form.dataset.dirty;
            form.requestSubmit();
          }
        }}
      />
      <span className="w-4 text-xs" aria-live="polite">
        {pending ? "…" : state?.error ? <span className="text-red-600" title={state.error}>!</span> : state?.message ? <span className="text-emerald-600">✓</span> : null}
      </span>
      {state?.error ? <span className="text-xs text-red-600">{state.error}</span> : null}
    </form>
  );
}
