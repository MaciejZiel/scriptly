import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const color = (name: string) => `oklch(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: "class",
  // hover: only applies to a mouse or trackpad; on touch screens it would stick after a tap.
  future: { hoverOnlyWhenSupported: true },
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        border: color("border"),
        input: color("input"),
        ring: color("ring"),
        background: color("background"),
        foreground: color("foreground"),
        faint: color("faint"),
        tape: color("tape"),
        signal: { DEFAULT: color("signal"), foreground: color("signal-foreground") },
        primary: { DEFAULT: color("primary"), foreground: color("primary-foreground") },
        secondary: { DEFAULT: color("secondary"), foreground: color("foreground") },
        destructive: { DEFAULT: color("destructive"), foreground: color("destructive-foreground") },
        muted: { DEFAULT: color("muted"), foreground: color("muted-foreground") },
        popover: { DEFAULT: color("popover"), foreground: color("popover-foreground") },
        success: color("success"),
      },
      borderRadius: {
        sm: "calc(var(--radius) - 3px)",
        DEFAULT: "var(--radius)",
        md: "var(--radius)",
        lg: "calc(var(--radius) + 4px)",
      },
      boxShadow: {
        lift: "var(--lift)",
      },
      fontFamily: {
        sans: ["Archivo", "system-ui", "sans-serif"],
        mono: ["Martian Mono", "ui-monospace", "monospace"],
      },
      fontSize: {
        // Roles: meta (13) < ui (15, controls and lists) < read (17, the transcript) < title (20) < doc (38, the open transcript)
        meta: ["0.8125rem", { lineHeight: "1.125rem" }],
        ui: ["0.9375rem", { lineHeight: "1.4" }],
        read: ["1.0625rem", { lineHeight: "1.66" }],
        title: ["1.25rem", { lineHeight: "1.2" }],
        doc: ["2.375rem", { lineHeight: "1.06" }],
      },
      maxWidth: {
        // 66 characters of 17px Archivo plus the 4.5rem timecode column.
        reader: "47.5rem",
      },
      transitionTimingFunction: {
        // Strong ease-out: quick to respond, soft to land.
        out: "cubic-bezier(0.23, 1, 0.32, 1)",
      },
    },
  },
  plugins: [animate],
} satisfies Config;
