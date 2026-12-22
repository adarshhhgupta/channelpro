import defaultColors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
export default {
  // These names are put together at run time (`ws-badge-${tone}`), so the scanner cannot see them.
  safelist: ['ws-badge-good', 'ws-badge-warn', 'ws-badge-bad', 'ws-badge-ink'],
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
        // Brand shades as DEFAULT (`bg-amber`), with Tailwind's numbered scale kept (`bg-amber-700`).
        green: { ...defaultColors.green, DEFAULT: '#2F7D5B' },
        amber: { ...defaultColors.amber, DEFAULT: '#B98026' },
        red: { ...defaultColors.red, DEFAULT: '#B14A3D' },
      },
    },
  },
  plugins: [],
}
