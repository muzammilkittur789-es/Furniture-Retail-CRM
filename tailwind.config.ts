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
        // Harmonized directly to the Furniture OS Royal Navy Blue Armchair icon palette
        indigo: {
          50: "#EFF4FB",
          100: "#E0E9F7",
          200: "#C2D4EF",
          300: "#93B3E3",
          400: "#5B87CE",
          500: "#26478D",
          600: "#19377B",
          700: "#132B63",
          800: "#0E214E",
          900: "#091638",
          950: "#050D24",
        },
        brand: {
          50: "#EFF4FB",
          100: "#E0E9F7",
          200: "#C2D4EF",
          300: "#93B3E3",
          400: "#5B87CE",
          500: "#26478D",
          600: "#19377B",
          700: "#132B63",
          800: "#0E214E",
          900: "#091638",
          950: "#050D24",
        },
      },
      boxShadow: {
        card: "0 2px 10px 0 rgba(9, 22, 56, 0.06), 0 1px 3px 0 rgba(9, 22, 56, 0.04)",
        "card-hover": "0 10px 25px -5px rgba(25, 55, 123, 0.16), 0 8px 10px -6px rgba(9, 22, 56, 0.07)",
        brand: "0 4px 14px 0 rgba(25, 55, 123, 0.28)",
        emerald: "0 4px 14px 0 rgba(16, 185, 129, 0.25)",
      },
    },
  },
  plugins: [],
};
export default config;
