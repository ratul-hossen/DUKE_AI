"use client";

/** Small iOS-style controls shared by the chat UI. */

/** Segmented control with a sliding thumb. Options are equal width so the thumb can slide. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = "md",
}: {
  options: { id: T; label: string; title?: string }[];
  value: T;
  onChange: (id: T) => void;
  size?: "sm" | "md";
}) {
  const index = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <div
      role="radiogroup"
      className="relative grid rounded-full bg-hover p-[3px]"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden
        className="absolute inset-y-[3px] left-[3px] rounded-full bg-[var(--thumb)] shadow-[0_1px_3px_rgb(0_0_0/0.18)] transition-transform duration-300 ease-[var(--ease)]"
        style={{ width: `calc((100% - 6px) / ${options.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={o.id === value}
          title={o.title}
          onClick={() => onChange(o.id)}
          className={`relative z-10 rounded-full font-medium transition-colors duration-200 ${size === "sm" ? "px-3 py-1 text-[12px]" : "px-3.5 py-1.5 text-[13px]"} ${o.id === value ? "text-ink" : "text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** On/off switch. */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-300 ${checked ? "bg-[#30d158]" : "bg-surface-3"}`}
    >
      <span
        className={`absolute left-[2px] top-[2px] size-[18px] rounded-full bg-white shadow-[0_2px_4px_rgb(0_0_0/0.25)] transition-transform duration-300 ease-[var(--ease)] ${checked ? "translate-x-4" : ""}`}
      />
    </button>
  );
}
