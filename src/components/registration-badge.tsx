import { registrationState, type RegistrationWindow } from "@/lib/registration";
import { formatDateTimeCompact } from "@/lib/time";
import { Badge } from "./ui";

export function RegistrationBadge({ exam, now = new Date() }: { exam: RegistrationWindow; now?: Date }) {
  if (exam.status === "draft") return <Badge tone="zinc">Koncept</Badge>;
  switch (registrationState(exam, now)) {
    case "unscheduled":
      return <Badge tone="zinc">Nenaplánováno</Badge>;
    case "scheduled":
      return <Badge tone="amber">Otevře se {formatDateTimeCompact(exam.registrationOpensAt!)}</Badge>;
    case "open":
      return <Badge tone="green">Otevřeno{exam.registrationClosesAt ? ` do ${formatDateTimeCompact(exam.registrationClosesAt)}` : ""}</Badge>;
    case "closed":
      return <Badge tone="red">Uzavřeno</Badge>;
  }
}
