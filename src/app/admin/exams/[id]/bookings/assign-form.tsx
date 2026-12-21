"use client";

import { useActionState } from "react";
import { adminAssignAction, type ActionState } from "@/actions/admin";
import { FormResult, SubmitButton } from "@/components/form-controls";
import { Input, Select } from "@/components/ui";

export function AssignForm({ examId, options }: { examId: string; options: { id: string; label: string }[] }) {
  const [state, action] = useActionState<ActionState, FormData>(adminAssignAction, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="examId" value={examId} />
      <Input name="email" type="email" required placeholder="E-mail studenta" aria-label="E-mail studenta" />
      <Select name="slotId" required defaultValue="" aria-label="Termín">
        <option value="" disabled>Termín…</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </Select>
      <label className="flex items-center gap-2 py-1 text-sm text-zinc-700">
        <input type="checkbox" name="notify" defaultChecked className="size-4 rounded border-zinc-300" />
        Poslat potvrzení e-mailem
      </label>
      <SubmitButton pendingText="Zapisuji…" className="w-full">Zapsat</SubmitButton>
      <FormResult state={state} />
    </form>
  );
}
