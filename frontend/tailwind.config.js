/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Arial", "sans-serif"] },
      colors: {
        ink: "#0A0A0A", navy: "#0B2A5B", "navy-2": "#153B7A", "navy-soft": "#E9EEF7",
        mist: "#F4F4F2", line: "#DCDCD8", gray: "#555555", danger: "#A11B1B",
      },
    },
  },
};
