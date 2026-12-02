import animate from "tailwindcss-animate";
import colors from "tailwindcss/colors";
import defaultTheme from "tailwindcss/defaultTheme";

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      // One face for every text, Google Sans Flex (bundled in main.tsx, works offline; has the Vietnamese and IPA
      // letters). "mono" is the same face: index.css gives it even-width digits so number columns still line up
      fontFamily: {
        sans: ['"Google Sans Flex Variable"', ...defaultTheme.fontFamily.sans],
        mono: ['"Google Sans Flex Variable"', ...defaultTheme.fontFamily.sans],
      },
      colors: {
        // The v2 look is teal (#0F766E = teal-700): "cyan", the accent of the whole app, is drawn in teal
        cyan: colors.teal,
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        skill: {
          vocab: {
            DEFAULT: "hsl(var(--skill-vocab))",
            soft: "hsl(var(--skill-vocab-soft))",
            fg: "hsl(var(--skill-vocab-fg))",
            border: "hsl(var(--skill-vocab-border))",
          },
          speak: {
            DEFAULT: "hsl(var(--skill-speak))",
            soft: "hsl(var(--skill-speak-soft))",
            fg: "hsl(var(--skill-speak-fg))",
            border: "hsl(var(--skill-speak-border))",
          },
          grammar: {
            DEFAULT: "hsl(var(--skill-grammar))",
            soft: "hsl(var(--skill-grammar-soft))",
            fg: "hsl(var(--skill-grammar-fg))",
            border: "hsl(var(--skill-grammar-border))",
          },
          sound: {
            DEFAULT: "hsl(var(--skill-sound))",
            soft: "hsl(var(--skill-sound-soft))",
            fg: "hsl(var(--skill-sound-fg))",
            border: "hsl(var(--skill-sound-border))",
          },
        },
        streak: {
          DEFAULT: "hsl(var(--streak))",
          soft: "hsl(var(--streak-soft))",
          fg: "hsl(var(--streak-fg))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          soft: "hsl(var(--success-soft))",
          fg: "hsl(var(--success-fg))",
          border: "hsl(var(--success-border))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      // Motion tokens (docs/design/animation-upgrade-plan.md §3): one set of durations and easings for the app.
      // tailwindcss-animate reads these too, so duration-fast / ease-out-soft work on animate-in as well.
      transitionDuration: {
        instant: "80ms",
        fast: "150ms",
        base: "220ms",
        slow: "320ms",
        celebrate: "700ms",
      },
      transitionTimingFunction: {
        "out-soft": "cubic-bezier(0.22, 1, 0.36, 1)",
        "in-soft": "cubic-bezier(0.4, 0, 1, 1)",
        pop: "cubic-bezier(0.34, 1.56, 0.64, 1)",
      },
      // Enter animations fill "backwards" only: no transform stays on the element afterwards (a transform would
      // become the containing block of a fixed popup inside it). Every one is switched off by Reduce Motion in
      // index.css.
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        // A message, a hint or an answer that appears
        "rise-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        // Chat: the partner's bubble rises from the left, the learner's from the right
        "bubble-in": {
          from: { opacity: "0", transform: "translateY(8px) scale(0.98)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "bubble-in-mine": {
          from: { opacity: "0", transform: "translate(8px, 6px) scale(0.98)" },
          to: { opacity: "1", transform: "translate(0, 0) scale(1)" },
        },
        // The next step of a session comes in from the right; going back, from the left
        "step-in-right": {
          from: { opacity: "0", transform: "translateX(12px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        "step-in-left": {
          from: { opacity: "0", transform: "translateX(-12px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        // A check mark drawn stroke by stroke (path with pathLength="1")
        draw: {
          from: { strokeDashoffset: "1" },
          to: { strokeDashoffset: "0" },
        },
        // A celebration card, a badge
        "celebrate-pop": {
          "0%": { opacity: "0", transform: "scale(0.92)" },
          "60%": { opacity: "1", transform: "scale(1.02)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        // Microphone listening: a ring spreading out
        ripple: {
          "0%": { opacity: "0.45", transform: "scale(1)" },
          "100%": { opacity: "0", transform: "scale(1.9)" },
        },
        // A light passing once over a bar that grew, or over a loading block
        sheen: {
          "0%": { opacity: "0", transform: "translateX(-100%)" },
          "30%": { opacity: "1" },
          "100%": { opacity: "0", transform: "translateX(100%)" },
        },
        shimmer: {
          from: { transform: "translateX(-100%)" },
          to: { transform: "translateX(100%)" },
        },
        // Two small shakes, then still for the rest of the 4 seconds (a chest waiting to be opened)
        wiggle: {
          "0%, 20%, 100%": { transform: "rotate(0deg)" },
          "4%": { transform: "rotate(-8deg)" },
          "8%": { transform: "rotate(7deg)" },
          "12%": { transform: "rotate(-5deg)" },
          "16%": { transform: "rotate(3deg)" },
        },
        // A combo reached: the pill lights up once
        glow: {
          "0%, 100%": { opacity: "0" },
          "35%": { opacity: "1" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "rise-in": "rise-in 220ms cubic-bezier(0.22, 1, 0.36, 1) backwards",
        "bubble-in": "bubble-in 220ms cubic-bezier(0.22, 1, 0.36, 1) backwards",
        "bubble-in-mine": "bubble-in-mine 220ms cubic-bezier(0.22, 1, 0.36, 1) backwards",
        "step-in-right": "step-in-right 220ms cubic-bezier(0.22, 1, 0.36, 1) backwards",
        "step-in-left": "step-in-left 220ms cubic-bezier(0.22, 1, 0.36, 1) backwards",
        draw: "draw 260ms cubic-bezier(0.22, 1, 0.36, 1) 60ms backwards",
        "celebrate-pop": "celebrate-pop 420ms cubic-bezier(0.34, 1.56, 0.64, 1) backwards",
        ripple: "ripple 1.2s linear infinite",
        sheen: "sheen 700ms cubic-bezier(0.22, 1, 0.36, 1)",
        shimmer: "shimmer 1.2s linear infinite",
        wiggle: "wiggle 4s ease-in-out infinite",
        glow: "glow 700ms cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  // Provides the animate-in / fade-in / zoom-in / slide-in-from-* utilities used across the UI
  plugins: [animate],
};
