/** Vzhledy aplikace. CSS je v globals.css pod [data-theme="…"]. */
export const THEMES = [
  { id: "aula", name: "Aula", description: "Námořnická modř, Baskerville" },
  { id: "pergamen", name: "Pergamen", description: "Krémový papír, bordó, Garamond" },
  { id: "knihovna", name: "Knihovna", description: "Tmavě zelená, Cormorant" },
  { id: "archiv", name: "Archiv", description: "Sépie, Spectral" },
  { id: "seminar", name: "Seminář", description: "Černobílá, ostré hrany" },
  { id: "rektorat", name: "Rektorát", description: "Švestková, Playfair" },
  { id: "kampus", name: "Kampus", description: "Petrolejová, Literata" },
  { id: "disertace", name: "Disertace", description: "Bílý papír, tmavě červená, Crimson" },
  { id: "atrium", name: "Atrium", description: "Terakota, Fraunces" },
  { id: "neutralni", name: "Neutrální", description: "Šedá, bezpatkové písmo" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const DEFAULT_THEME: ThemeId = "aula";

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && THEMES.some((t) => t.id === value);
}
