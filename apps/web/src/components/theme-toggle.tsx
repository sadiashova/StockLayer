"use client";

import { useTheme, type ThemeChoice } from "@/lib/theme";

const choices: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

/** Light / dark / system switch. The choice is saved in this browser. */
export function ThemeToggle() {
  const { choice, setChoice } = useTheme();
  return (
    <div role="radiogroup" aria-label="Colour theme" className="inline-flex rounded-md border border-border bg-surface p-0.5">
      {choices.map((c) => (
        <button
          key={c.value}
          type="button"
          role="radio"
          aria-checked={choice === c.value}
          onClick={() => setChoice(c.value)}
          className={
            "rounded px-2.5 py-1 text-xs font-medium " +
            (choice === c.value ? "bg-primary text-primary-fg" : "text-muted hover:text-fg")
          }
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}
