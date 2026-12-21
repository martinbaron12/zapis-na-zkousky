"use client";

import { useActionState } from "react";
import { magicLinkAction } from "@/actions/auth";
import { FormResult, SubmitButton } from "@/components/form-controls";

export function MagicForm({ token, next }: { token: string; next?: string }) {
  const [state, action] = useActionState(magicLinkAction, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="next" value={next ?? ""} />
      <SubmitButton size="lg" className="w-full" pendingText="Přihlašuji…" autoFocus>
        Přihlásit se
      </SubmitButton>
      <FormResult state={state} />
    </form>
  );
}
