import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0f172a",
        paper: "#f6f3ea",
        ember: "#d97706",
        moss: "#1f3b2d",
        clay: "#c2410c",
        mist: "#d8e2dc",
      },
      boxShadow: {
        panel: "0 20px 60px rgba(15, 23, 42, 0.14)",
      },
      borderRadius: {
        xl: "1rem",
        "2xl": "1.5rem",
      },
      fontFamily: {
        sans: ["Segoe UI", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
