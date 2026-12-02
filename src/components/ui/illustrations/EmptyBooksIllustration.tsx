/**
 * Friendly open notebook illustration for empty states (Today empty, Review empty, Analytics empty).
 * Uses theme CSS custom properties so it adapts cleanly across light and dark modes.
 */
export function EmptyBooksIllustration({ className = "h-24 w-24" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="60" cy="62" r="46" fill="hsl(var(--skill-vocab-soft))" />
      <circle cx="95" cy="30" r="7" fill="hsl(var(--skill-speak-soft))" />
      <circle cx="24" cy="40" r="5" fill="hsl(var(--skill-grammar-soft))" />

      {/* Back page stack */}
      <rect x="26" y="34" width="68" height="60" rx="10" fill="hsl(var(--card))" stroke="hsl(var(--border))" strokeWidth="2.5" />

      {/* Left page */}
      <path
        d="M60 39C48 34 36 35 28 39V86C36 82 48 81 60 86V39Z"
        fill="hsl(var(--card))"
        stroke="hsl(var(--primary))"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* Right page */}
      <path
        d="M60 39C72 34 84 35 92 39V86C84 82 72 81 60 86V39Z"
        fill="hsl(var(--skill-speak-soft))"
        stroke="hsl(var(--primary))"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Lines on left page */}
      <path d="M36 51H51" stroke="hsl(var(--muted-foreground))" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M36 61H51" stroke="hsl(var(--muted-foreground))" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M36 71H47" stroke="hsl(var(--muted-foreground))" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" />

      {/* Sparkle badge on right */}
      <path
        d="M76 52L78.4 57.6L84 60L78.4 62.4L76 68L73.6 62.4L68 60L73.6 57.6L76 52Z"
        fill="hsl(var(--skill-vocab))"
      />

      {/* Rising top sparkle */}
      <path
        d="M60 16L62 21L67 23L62 25L60 30L58 25L53 23L58 21L60 16Z"
        fill="hsl(var(--streak))"
      />
    </svg>
  );
}
