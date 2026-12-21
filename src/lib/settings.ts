import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { DEFAULT_THEME, isThemeId, type ThemeId } from "./themes";

const THEME_KEY = "theme";

/** Aktivní vzhled (jeden dotaz na request; při chybě DB výchozí vzhled). */
export const getTheme = cache(async (): Promise<ThemeId> => {
  try {
    const [row] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, THEME_KEY))
      .limit(1);
    return isThemeId(row?.value) ? row.value : DEFAULT_THEME;
  } catch (err) {
    console.error("Načtení vzhledu selhalo:", err);
    return DEFAULT_THEME;
  }
});

export async function setTheme(theme: ThemeId): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key: THEME_KEY, value: theme })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: theme, updatedAt: new Date() } });
}
