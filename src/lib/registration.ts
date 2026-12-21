export type RegistrationState = "unscheduled" | "scheduled" | "open" | "closed";

export interface RegistrationWindow {
  status: "draft" | "published" | "archived";
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
}

/** Stav zápisu v daném okamžiku. Jediný zdroj pravdy pro server i klienta. */
export function registrationState(exam: RegistrationWindow, now: Date): RegistrationState {
  if (exam.status === "archived") return "closed";
  if (!exam.registrationOpensAt) return "unscheduled";
  if (now.getTime() < exam.registrationOpensAt.getTime()) return "scheduled";
  if (exam.registrationClosesAt && now.getTime() >= exam.registrationClosesAt.getTime()) {
    return "closed";
  }
  return "open";
}

export const registrationStateLabel: Record<RegistrationState, string> = {
  unscheduled: "Zápis není naplánován",
  scheduled: "Zápis se brzy otevře",
  open: "Zápis je otevřen",
  closed: "Zápis je uzavřen",
};
