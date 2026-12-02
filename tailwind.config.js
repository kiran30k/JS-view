/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          crimson: '#9E3424',
          gold: '#D4A853',
          dark: '#0B0F17',
          panel: '#111827',
          card: '#161F30',
          border: '#232F46',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'Noto Sans Telugu', 'sans-serif'],
        telugu: ['Noto Sans Telugu', 'Gautami', 'Vani', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
