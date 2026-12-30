"use client";
// Small pieces shared by the map's panels: the glass look, 44 px buttons
// (fingers on an iPad), switch rows for the popovers.
import type { ReactNode } from "react";

/** The frosted panels over the map. */
export const glass = "bg-white/80 backdrop-blur-md border border-white/70 shadow-soft";
/** A square icon button, 44 px: big enough for a finger. */
export const iconButton = "grid place-items-center w-11 h-11 shrink-0 rounded-xl text-violet-700 hover:bg-violet-100 transition-colors";
/** A pill button inside a popover or card, 44 px tall. */
export const pill = "min-h-11 px-3.5 rounded-full font-display font-bold text-sm transition-colors";
/** A card's small text (dates, notes, verses): on a screen seen from across the room, as large as the names on the map. */
export const cardSmall = "text-sm min-[1400px]:text-base";
/** The people of an event, as buttons to their genealogy: tall enough for a finger. */
export const personChip = "inline-flex items-center min-h-9 px-3 rounded-full bg-white border border-violet-200 text-sm min-[1400px]:text-base font-bold text-violet-700 hover:bg-violet-100";
/** The popovers' and sheets' card. */
export const panel = "card p-4 text-sm text-ink-soft flex flex-col gap-3";

export type Choices<T> = readonly (readonly [value: T, text: string])[];

type ChoiceProps<T> = {
  label: string;
  choices: Choices<T>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  radio?: boolean;
  buttonClass?: string;
};

/** A single choice in Gráficos or Clima. */
export function ChoiceButtons<T>({ label, choices, value, onChange, disabled = false, radio = false, buttonClass = "min-h-9 px-3 disabled:pointer-events-none" }: ChoiceProps<T>) {
  return (
    <div className="flex flex-wrap gap-1.5" role={radio ? "radiogroup" : "group"} aria-label={label} aria-disabled={disabled}>
      {choices.map(([option, text]) => {
        const selected = value === option;
        const color = selected ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-700 hover:bg-violet-100";
        return (
          <button
            key={text}
            type="button"
            role={radio ? "radio" : undefined}
            aria-checked={radio ? selected : undefined}
            aria-pressed={radio ? undefined : selected}
            onClick={() => onChange(option)}
            disabled={disabled}
            className={`${buttonClass} rounded-full font-bold transition-colors disabled:opacity-40 ${color}`}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

/** A setting that is on or off, as a whole row (easy to hit), with its key when it has one. */
export function ToggleRow({ label, hint, on, onChange, shortcut, icon }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void; shortcut?: string; icon?: ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="w-full min-h-11 flex items-center gap-3 px-2 -mx-2 rounded-xl text-left hover:bg-violet-50 transition-colors"
    >
      {icon && <span className="w-5 h-5 shrink-0 text-violet-600">{icon}</span>}
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-ink">
          {label}
          {shortcut && <kbd className="ml-1.5 px-1.5 rounded bg-violet-50 font-mono text-xs text-violet-600">{shortcut}</kbd>}
        </span>
        {hint && <span className="block text-xs text-ink-soft">{hint}</span>}
      </span>
      <span className={`relative w-10 h-6 shrink-0 rounded-full transition-colors ${on ? "bg-violet-600" : "bg-violet-200"}`} aria-hidden>
        <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-[left] ${on ? "left-5" : "left-1"}`} />
      </span>
    </button>
  );
}

/** A plain row that does something (Cámara's actions), with its key. */
export function ActionRow({ label, onClick, shortcut, icon, active }: { label: string; onClick: () => void; shortcut?: string; icon?: ReactNode; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`w-full min-h-11 flex items-center gap-3 px-2 -mx-2 rounded-xl text-left transition-colors ${active ? "bg-violet-600 text-white" : "hover:bg-violet-50 text-ink"}`}
    >
      {icon && <span className={`w-5 h-5 shrink-0 ${active ? "text-white" : "text-violet-600"}`}>{icon}</span>}
      <span className="flex-1 font-semibold">{label}</span>
      {shortcut && <kbd className={`px-1.5 rounded font-mono text-xs ${active ? "bg-white/20 text-white" : "bg-violet-50 text-violet-600"}`}>{shortcut}</kbd>}
    </button>
  );
}

/** A person walking, for the walk buttons. */
export function WalkIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="13" cy="4" r="1.8" />
      <path d="M10 21l2-6 3 3v3M12 15l-1-5 4 1 3 3M11 10l-3 2-1 4" />
    </svg>
  );
}
