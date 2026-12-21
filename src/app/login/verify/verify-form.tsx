"use client";

import { useActionState } from "react";
import { resendCodeAction, verifyCodeAction } from "@/actions/auth";
import { FormResult, SubmitButton } from "@/components/form-controls";
import { Input } from "@/components/ui";

export function VerifyForm({ email, next }: { email: string; next?: string }) {
  const [state, action] = useActionState(verifyCodeAction, null);
  const [resendState, resendAction] = useActionState(resendCodeAction, null);
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-3">
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="next" value={next ?? ""} />
        <Input
          id="code"
          name="code"
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          placeholder="000000"
          aria-label="Kód z e-mailu"
          className="h-14 text-center font-mono text-2xl tracking-[0.4em]"
        />
        <FormResult state={state} />
        <SubmitButton size="lg" className="w-full" pendingText="Ověřuji…">
          Přihlásit se
        </SubmitButton>
      </form>
      <form action={resendAction} className="flex items-center gap-3">
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="next" value={next ?? ""} />
        <SubmitButton variant="ghost" size="sm" pendingText="Odesílám…">
          Poslat znovu
        </SubmitButton>
        <FormResult state={resendState} />
      </form>
    </div>
  );
}
