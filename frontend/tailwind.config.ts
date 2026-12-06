import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const color = (name: string) => `oklch(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        border: color("border"),
        input: color("input"),
        ring: color("ring"),
        background: color("background"),
        foreground: color("foreground"),
        primary: { DEFAULT: color("primary"), foreground: color("primary-foreground") },
        secondary: { DEFAULT: color("secondary"), foreground: color("secondary-foreground") },
        destructive: { DEFAULT: color("destructive"), foreground: color("destructive-foreground") },
        muted: { DEFAULT: color("muted"), foreground: color("muted-foreground") },
        accent: { DEFAULT: color("accent"), foreground: color("accent-foreground") },
        popover: { DEFAULT: color("popover"), foreground: color("popover-foreground") },
        card: { DEFAULT: color("card"), foreground: color("card-foreground") },
        caption: { DEFAULT: color("caption"), foreground: color("caption-foreground") },
        success: color("success"),
        rail: {
          DEFAULT: color("rail"),
          foreground: color("rail-foreground"),
          muted: color("rail-muted"),
          hover: color("rail-hover"),
          line: color("rail-line"),
        },
      },
      borderRadius: {
        sm: "calc(var(--radius) - 2px)",
        DEFAULT: "var(--radius)",
        md: "var(--radius)",
        lg: "calc(var(--radius) + 2px)",
      },
      fontFamily: {
        sans: ["Atkinson Hyperlegible Next Variable", "system-ui", "sans-serif"],
        mono: ["Atkinson Hyperlegible Mono Variable", "ui-monospace", "monospace"],
      },
      fontSize: {
        // Roles: meta (13) < ui (14, text-sm) < body (16) < read (17, transcript) < title (20) < page (24)
        meta: ["0.8125rem", { lineHeight: "1.125rem" }],
        read: ["1.0625rem", { lineHeight: "1.75rem" }],
      },
      maxWidth: {
        // About 68 characters of 17px Atkinson plus the 4.5rem timecode gutter.
        reader: "46rem",
      },
    },
  },
  plugins: [animate],
} satisfies Config;
