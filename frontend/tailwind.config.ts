import type { Config } from "tailwindcss";
import defaultTheme from "tailwindcss/defaultTheme";

// Black and white only: ink is the brand colour, the greys are for surfaces and borders.
// Fraunces (display) gives the app its voice; Hanken Grotesk does the work.
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0a0a0a",
        paper: "#ffffff",
        mist: "#f4f4f4",
        line: "#e5e5e5",
        slate: "#6b6b6b",
      },
      fontFamily: {
        sans: ["var(--font-ui)", ...defaultTheme.fontFamily.sans],
        display: ["var(--font-display)", "Georgia", "Times New Roman", "serif"],
      },
      // Packet-round shapes: inputs 12, cards 20, sheets 28, controls fully round.
      borderRadius: { card: "20px", sheet: "28px" },
      boxShadow: {
        card: "0 1px 2px rgba(0,0,0,0.06), 0 8px 24px rgba(0,0,0,0.08)",
      },
    },
  },
  plugins: [],
};

export default config;
