/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#071536",
        cobalt: "#0755e8",
        mint: "#08755f",
        line: "#d9e1ec",
        marker: "#ffe566",
        mist: "#f5f8fc"
      },
      boxShadow: { lift: "0 18px 50px rgba(7, 21, 54, .10), 0 2px 7px rgba(7, 21, 54, .06)" }
    }
  },
  plugins: []
};

