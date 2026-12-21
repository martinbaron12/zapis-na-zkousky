const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_RE.test(email) && /\.[a-z]{2,}$/.test(email);
}

/**
 * Vytáhne e-maily z libovolného textu (řádky, čárky, středníky, „Jméno <email>“,
 * sloupec zkopírovaný z Excelu…). Vrátí unikátní platné a seznam neplatných.
 */
export function parseEmailList(text: string): { valid: string[]; invalid: string[] } {
  const tokens = text.split(/[\s,;<>"'()[\]]+/).filter(Boolean);
  const valid = new Set<string>();
  const invalid = new Set<string>();
  for (const raw of tokens) {
    if (!raw.includes("@")) continue; // jména a jiný text ignorujeme
    const email = normalizeEmail(raw.replace(/^mailto:/i, "").replace(/[.]+$/, ""));
    if (isValidEmail(email)) valid.add(email);
    else invalid.add(raw);
  }
  return { valid: [...valid], invalid: [...invalid] };
}
