import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-outfit)", "Outfit", "system-ui", "sans-serif"],
        serif: ["var(--font-outfit)", "Outfit", "system-ui", "sans-serif"],
        display: ["var(--font-outfit)", "Outfit", "system-ui", "sans-serif"],
      },
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        brand: {
          50: "#FBF7F0",
          100: "#F3E9DB",
          200: "#E5D3BA",
          300: "#D1B48E",
          400: "#C69E6B",
          500: "#8E5D33",
          600: "#6F4523",
          700: "#583418",
          800: "#432610",
          900: "#301B0B",
        },
        // Primary Interactive Theme: Warm Walnut Brown & Champagne Beige
        indigo: {
          50: "#FBF7F0",
          100: "#F3E9DB",
          200: "#E5D3BA",
          300: "#D1B48E",
          400: "#C69E6B",
          500: "#8E5D33",
          600: "#6F4523",
          700: "#583418",
          800: "#432610",
          900: "#301B0B",
          950: "#1F1006",
        },
        // Warm Beige Surfaces & Deep Espresso Dark Neutrals
        slate: {
          50: "#FAF6F0",
          100: "#F2EAE0",
          200: "#E5DBD0",
          300: "#D3C4B4",
          400: "#9B8A79",
          500: "#766556",
          600: "#5C4C3E",
          700: "#46382C",
          800: "#35271D",
          900: "#241913",
          950: "#170F0B",
        },
      },
      boxShadow: {
        card: "0 2px 10px 0 rgba(36, 25, 19, 0.05), 0 1px 3px 0 rgba(36, 25, 19, 0.03)",
        "card-hover": "0 10px 25px -5px rgba(36, 25, 19, 0.09), 0 8px 10px -6px rgba(36, 25, 19, 0.04)",
        brand: "0 4px 14px 0 rgba(111, 69, 35, 0.25)",
        emerald: "0 4px 14px 0 rgba(16, 185, 129, 0.25)",
      },
    },
  },
  plugins: [],
};
export default config;
