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
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  // Provides the animate-in / fade-in / zoom-in / slide-in-from-* utilities used across the UI
  plugins: [animate],
};
