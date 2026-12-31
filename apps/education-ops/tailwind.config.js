/** MaxP Design Tokens — Petrol & Persimmon (single source of colour values). */
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/**/*.{html,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        petrol: { DEFAULT: '#013735', hover: '#014744', tint: '#e6f1ef', tint2: '#d4e7e4' },
        accent: { DEFAULT: '#e2603f', hover: '#cb5334', tint: '#fef0eb', ink: '#b83d1c' },
        canvas: '#f4f6f5',
        surface: '#ffffff',
        subtle: '#fafbfb',
        hover: '#edf2f0',
        line: { DEFAULT: '#d8e2df', subdued: '#e7eeec' },
        ink: '#132624',
        muted: '#5f6f6c',
        success: '#1f7a5c',
        warning: '#b7791f',
        danger: '#b42318',
      },
      fontFamily: {
        sans: ['"IBM Plex Sans Arabic"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
