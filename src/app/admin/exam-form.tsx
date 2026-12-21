"use client";

import { useActionState } from "react";
import { createExamAction, updateExamAction, type ActionState } from "@/actions/admin";
import { FormResult, SubmitButton } from "@/components/form-controls";
import { Input, Label, Select, Textarea } from "@/components/ui";

export interface ExamFormValues {
  id?: string;
  title: string;
  description: string;
  location: string;
  access: "invited" | "public";
  status: "draft" | "published" | "archived";
  opensAt: string;
  closesAt: string;
  allowSelfCancel: boolean;
  sendConfirmations: boolean;
  allowSwaps: boolean;
}

export function ExamForm({ values }: { values: ExamFormValues }) {
  const action = values.id ? updateExamAction : createExamAction;
  const [state, formAction] = useActionState<ActionState, FormData>(action, null);
  return (
    <form action={formAction} className="space-y-4">
      {values.id ? <input type="hidden" name="examId" value={values.id} /> : null}
      <div>
        <Label htmlFor="title">Název</Label>
        <Input id="title" name="title" required maxLength={200} defaultValue={values.title} />
      </div>
      <div>
        <Label htmlFor="description">Popis</Label>
        <Textarea id="description" name="description" rows={3} maxLength={5000} defaultValue={values.description} />
      </div>
      <div>
        <Label htmlFor="location">Místo</Label>
        <Input id="location" name="location" maxLength={200} defaultValue={values.location} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="opensAt">Zápis od</Label>
          <Input id="opensAt" name="opensAt" type="datetime-local" defaultValue={values.opensAt} />
        </div>
        <div>
          <Label htmlFor="closesAt">Zápis do (nepovinné)</Label>
          <Input id="closesAt" name="closesAt" type="datetime-local" defaultValue={values.closesAt} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="access">Přístup</Label>
          <Select id="access" name="access" defaultValue={values.access}>
            <option value="invited">Jen pozvaní</option>
            <option value="public">Kdokoli s odkazem</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="status">Stav</Label>
          <Select id="status" name="status" defaultValue={values.status}>
            <option value="draft">Koncept</option>
            <option value="published">Zveřejněno</option>
            <option value="archived">Archiv</option>
          </Select>
        </div>
      </div>
      <div className="space-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="allowSelfCancel" defaultChecked={values.allowSelfCancel} className="size-4 rounded border-zinc-300" />
          Student může termín zrušit / přesunout (během zápisu)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="sendConfirmations" defaultChecked={values.sendConfirmations} className="size-4 rounded border-zinc-300" />
          Posílat potvrzení e-mailem
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="allowSwaps" defaultChecked={values.allowSwaps} className="size-4 rounded border-zinc-300" />
          Povolit burzu termínů (výměny mezi studenty)
        </label>
      </div>
      <div className="flex items-center gap-3 pt-2">
        <SubmitButton pendingText="Ukládám…">{values.id ? "Uložit" : "Vytvořit"}</SubmitButton>
        <FormResult state={state} />
      </div>
    </form>
  );
}
