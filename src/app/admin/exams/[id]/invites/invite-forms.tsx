"use client";

import { useActionState } from "react";
import { addInvitesAction, sendInvitesAction, type ActionState } from "@/actions/admin";
import { FormResult, SubmitButton } from "@/components/form-controls";
import { Textarea } from "@/components/ui";

export function AddInvitesForm({ examId, canSend }: { examId: string; canSend: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(addInvitesAction, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="examId" value={examId} />
      <Textarea
        name="emails"
        rows={6}
        required
        aria-label="E-maily studentů"
        placeholder={"E-maily (jeden na řádek, nebo oddělené čárkou)"}
        className="font-mono text-xs"
      />
      <label className="flex items-center gap-2 py-1 text-sm text-zinc-700">
        <input type="checkbox" name="sendNow" defaultChecked={canSend} disabled={!canSend} className="size-4 rounded border-zinc-300" />
        Hned poslat pozvánku
      </label>
      <SubmitButton pendingText="Přidávám…" className="w-full">Přidat</SubmitButton>
      <FormResult state={state} />
    </form>
  );
}

export function SendInvitesButtons({ examId, unsent, total, disabled }: { examId: string; unsent: number; total: number; disabled: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(sendInvitesAction, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="examId" value={examId} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="mode" value="unsent" disabled={disabled || unsent === 0} pendingText="Odesílám…">
          Odeslat neodeslaným ({unsent})
        </SubmitButton>
        <SubmitButton
          name="mode"
          value="all"
          variant="secondary"
          disabled={disabled || total === 0}
          pendingText="Odesílám…"
          confirm={`Poslat pozvánku znovu všem (${total})?`}
        >
          Poslat všem znovu
        </SubmitButton>
      </div>
      <FormResult state={state} />
    </form>
  );
}
