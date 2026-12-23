"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { confirmDialog } from "./confirm-dialog";
import { buttonClass } from "./ui";

type Variant = "primary" | "secondary" | "danger" | "ghost" | "success" | "dangerGhost";

/** Tlačítko formuláře, které během odesílání ukáže stav a zablokuje se. */
export function SubmitButton({
  children,
  pendingText,
  variant = "primary",
  size = "md",
  className,
  confirm,
  onClick,
  disabled,
  ...props
}: ComponentProps<"button"> & {
  pendingText?: ReactNode;
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  /** Pokud je zadáno, před odesláním se zobrazí potvrzovací okno. */
  confirm?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      {...props}
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      className={buttonClass(variant, size, className)}
      onClick={(e) => {
        if (confirm) {
          // Odeslání až po potvrzení v modálním okně.
          e.preventDefault();
          const button = e.currentTarget;
          void confirmDialog(confirm, {
            confirmText: typeof children === "string" ? children : "Potvrdit",
            danger: variant === "danger" || variant === "dangerGhost",
          }).then((ok) => {
            if (ok) button.form?.requestSubmit(button);
          });
          return;
        }
        onClick?.(e);
      }}
    >
      {pending ? (
        <>
          <Spinner />
          {pendingText ?? children}
        </>
      ) : (
        children
      )}
    </button>
  );
}

export function Spinner({ className = "size-4" }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
      <path d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function CopyButton({ value, label = "Kopírovat", className }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={buttonClass("secondary", "sm", className)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          window.prompt("Zkopírujte odkaz:", value);
          return;
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "Zkopírováno" : label}
    </button>
  );
}

export function FormResult({ state }: { state: { error?: string; message?: string } | null | undefined }) {
  if (!state) return null;
  if (state.error) {
    return <p role="alert" className="text-sm font-medium text-red-600">{state.error}</p>;
  }
  if (state.message) {
    return <p role="status" className="text-sm font-medium text-emerald-700">{state.message}</p>;
  }
  return null;
}
