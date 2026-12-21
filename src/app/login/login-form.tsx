"use client";

import { useActionState } from "react";
import { requestCodeAction } from "@/actions/auth";
import { FormResult, SubmitButton } from "@/components/form-controls";
import { Input } from "@/components/ui";

export function LoginForm({ defaultEmail, next }: { defaultEmail?: string; next?: string }) {
  const [state, action] = useActionState(requestCodeAction, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="next" value={next ?? ""} />
      <Input
        id="email"
        name="email"
        type="email"
        required
        autoComplete="email"
        autoFocus
        inputMode="email"
        placeholder="E-mail"
        aria-label="E-mail"
        defaultValue={defaultEmail}
        className="h-12 text-base"
      />
      <FormResult state={state} />
      <SubmitButton size="lg" className="w-full" pendingText="Odesílám…">
        Poslat kód
      </SubmitButton>
    </form>
  );
}
