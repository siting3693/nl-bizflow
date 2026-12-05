"use client";

import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Field, Input } from "@/components/ui/form";
import { Label } from "@/components/ui/typography";

/**
 * Password input with a visibility toggle and an always-present accessible
 * label ("Show password"/"Hide password").
 */
export function PasswordField({
  label,
  helperText,
  error,
  required = true,
  value,
  onChange,
  autoComplete,
  name,
}: {
  label: string;
  helperText?: string;
  error?: string;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  name?: string;
}) {
  const [visible, setVisible] = useState(false);
  const toggleId = useId();

  return (
    <Field label={label} helperText={helperText} error={error} required={required}>
      <div className="relative">
        <Input
          type={visible ? "text" : "password"}
          value={value}
          name={name}
          autoComplete={autoComplete}
          onChange={(event) => onChange(event.target.value)}
          className="pr-11"
        />
        <button
          id={toggleId}
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-2 text-muted-foreground transition-colors duration-[150ms] hover:text-foreground"
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="h-4 w-4" />
          ) : (
            <Eye aria-hidden="true" className="h-4 w-4" />
          )}
        </button>
      </div>
    </Field>
  );
}

/** Simple labelled wrapper for the plain (non-Field) inputs used in auth forms. */
export function AuthLabel({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <Label htmlFor={htmlFor} className="text-sm font-semibold">
      {children}
    </Label>
  );
}
