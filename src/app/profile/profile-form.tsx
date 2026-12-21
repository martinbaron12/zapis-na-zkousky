"use client";

import { useActionState } from "react";
import { updateProfileAction } from "@/actions/auth";
import { FormResult, SubmitButton } from "@/components/form-controls";
import { Input, Label } from "@/components/ui";

export function ProfileForm({ name }: { name: string }) {
  const [state, action] = useActionState(updateProfileAction, null);
  return (
    <form action={action} className="space-y-3">
      <div>
        <Label htmlFor="name">Jméno a příjmení</Label>
        <Input id="name" name="name" defaultValue={name} maxLength={100} autoComplete="name" />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton pendingText="Ukládám…">Uložit</SubmitButton>
        <FormResult state={state} />
      </div>
    </form>
  );
}
