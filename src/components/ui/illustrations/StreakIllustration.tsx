/**
 * Warm geometric streak flame badge inside a circular crest.
 */
export function StreakIllustration({ className = "h-16 w-16" }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" fill="none" aria-hidden="true" className={className}>
      <circle cx="48" cy="48" r="40" fill="hsl(var(--streak-soft))" />
      <path
        d="M50 18C50 18 68 32 68 51C68 64 58.8 74 47 74C35.2 74 28 64.5 28 53C28 43 34 35 38 31C38 37 41 40 41 40C41 31 45 23 50 18Z"
        fill="hsl(var(--streak))"
      />
      <path
        d="M48 44C48 44 57 51 57 59C57 65 53 69 47.5 69C42 69 38.5 65 38.5 59.5C38.5 54 42 49 48 44Z"
        fill="hsl(var(--skill-grammar-soft))"
      />
    </svg>
  );
}
