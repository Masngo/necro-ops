/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#07090d",
        bunker: "#0e131c",
        ember: "#f97316",
        pulse: "#38bdf8",
        hazard: "#ef4444",
      },
    },
  },
  plugins: [],
};
