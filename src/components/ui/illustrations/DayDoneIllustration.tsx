/**
 * Celebratory rosette badge illustration for completed day / finished review session.
 */
export function DayDoneIllustration({ className = "h-20 w-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 112 112" fill="none" aria-hidden="true" className={className}>
      <circle cx="56" cy="56" r="46" fill="hsl(var(--success-soft))" />
      <circle cx="20" cy="30" r="4" fill="hsl(var(--streak))" />
      <circle cx="92" cy="34" r="5" fill="hsl(var(--skill-vocab))" />
      <circle cx="88" cy="84" r="3.5" fill="hsl(var(--skill-speak))" />

      {/* Medal ribbons */}
      <path d="M40 72L34 96L47 89L54 98V74" fill="hsl(var(--primary))" fillOpacity="0.85" />
      <path d="M72 72L78 96L65 89L58 98V74" fill="hsl(var(--skill-vocab))" fillOpacity="0.85" />

      {/* Outer medallion */}
      <circle cx="56" cy="52" r="26" fill="hsl(var(--success))" />
      <circle cx="56" cy="52" r="20" fill="hsl(var(--card))" fillOpacity="0.16" />

      {/* Checkmark */}
      <path
        d="M45 52.5L52.5 60L68 44.5"
        stroke="white"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
