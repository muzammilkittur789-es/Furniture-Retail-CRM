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
        // Harmonized directly to the ShowroomOS Violet Armchair favicon palette
        indigo: {
          50: "#F6F3FF",
          100: "#EDE6FE",
          200: "#DDD0FE",
          300: "#CBA4FD",
          400: "#A478FA",
          500: "#8654F3",
          600: "#6C3CF4",
          700: "#5B2CE0",
          800: "#4A21BA",
          900: "#2F158C",
          950: "#1D0F66",
        },
        brand: {
          50: "#F6F3FF",
          100: "#EDE6FE",
          200: "#DDD0FE",
          300: "#CBA4FD",
          400: "#A478FA",
          500: "#8654F3",
          600: "#6C3CF4",
          700: "#5B2CE0",
          800: "#4A21BA",
          900: "#2F158C",
          950: "#1D0F66",
        },
      },
      boxShadow: {
        card: "0 2px 10px 0 rgba(29, 15, 102, 0.05), 0 1px 3px 0 rgba(29, 15, 102, 0.03)",
        "card-hover": "0 10px 25px -5px rgba(108, 60, 244, 0.14), 0 8px 10px -6px rgba(29, 15, 102, 0.06)",
        brand: "0 4px 14px 0 rgba(108, 60, 244, 0.28)",
        emerald: "0 4px 14px 0 rgba(16, 185, 129, 0.25)",
      },
    },
  },
  plugins: [],
};
export default config;
