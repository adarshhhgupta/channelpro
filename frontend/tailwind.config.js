/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: '#FAFAF7',
        ink: '#1C2624',
        brandSlate: '#46637A',
        green: '#2F7D5B',
        amber: '#B98026',
        red: '#B14A3D',
      },
    },
  },
  plugins: [],
}
