"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { setTheme } from "@/lib/settings";
import { isThemeId } from "@/lib/themes";

export async function setThemeAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const theme = formData.get("theme");
  if (!isThemeId(theme)) return;
  await setTheme(theme);
  revalidatePath("/", "layout");
}
