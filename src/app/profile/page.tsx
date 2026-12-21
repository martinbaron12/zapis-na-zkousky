import type { Metadata } from "next";
import { logoutAction, logoutEverywhereAction } from "@/actions/auth";
import { SubmitButton } from "@/components/form-controls";
import { requireUser } from "@/lib/auth";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profil" };

export default async function ProfilePage() {
  const user = await requireUser("/profile");
  return (
    <div className="mx-auto max-w-sm space-y-8 pt-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profil</h1>
        <p className="mt-1 text-sm text-zinc-500">{user.email}</p>
      </div>
      <ProfileForm name={user.name ?? ""} />
      <div className="flex flex-wrap gap-2 border-t border-zinc-200 pt-6">
        <form action={logoutAction}>
          <SubmitButton variant="secondary">Odhlásit</SubmitButton>
        </form>
        <form action={logoutEverywhereAction}>
          <SubmitButton variant="ghost" confirm="Odhlásit ze všech zařízení?">Odhlásit všude</SubmitButton>
        </form>
      </div>
    </div>
  );
}
