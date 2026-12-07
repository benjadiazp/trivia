/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      // "Game show at night" theme: a midnight stage, gold highlights and one
      // bright color per answer option.
      colors: {
        stage: {
          950: '#07061a',
          900: '#0e0b2b',
          800: '#171246',
          700: '#221a63',
          600: '#30278a',
          500: '#4536b8',
        },
        gold: {
          200: '#fff0bf',
          300: '#ffe08a',
          400: '#ffd24d',
          500: '#ffc21a',
          600: '#e6a800',
          700: '#a87800',
        },
        option: {
          a: '#22d3ee', // cyan
          b: '#f472b6', // magenta
          c: '#fbbf24', // amber
          d: '#a3e635', // lime
        },
      },
      fontFamily: {
        display: ['var(--font-display)', 'ui-rounded', 'system-ui', 'sans-serif'],
        sans: ['var(--font-body)', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        drift: {
          '0%, 100%': { transform: 'translate(0, 0) rotate(0deg)' },
          '50%': { transform: 'translate(6vw, 4vh) rotate(8deg)' },
        },
        'drift-reverse': {
          '0%, 100%': { transform: 'translate(0, 0) rotate(0deg)' },
          '50%': { transform: 'translate(-7vw, -3vh) rotate(-10deg)' },
        },
        twinkle: {
          '0%, 100%': { opacity: '0.25' },
          '50%': { opacity: '0.7' },
        },
        shine: {
          '0%': { transform: 'translateX(-120%) skewX(-20deg)' },
          '60%, 100%': { transform: 'translateX(220%) skewX(-20deg)' },
        },
        shake: {
          '0%, 100%': { transform: 'translateX(0)' },
          '20%, 60%': { transform: 'translateX(-10px)' },
          '40%, 80%': { transform: 'translateX(10px)' },
        },
        slam: {
          '0%': { transform: 'scale(3) rotate(-8deg)', opacity: '0' },
          '55%': { transform: 'scale(0.9) rotate(2deg)', opacity: '1' },
          '70%': { transform: 'scale(1.05) rotate(-1deg)' },
          '100%': { transform: 'scale(1) rotate(0)', opacity: '1' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        pop: {
          '0%': { transform: 'scale(0.6)', opacity: '0' },
          '60%': { transform: 'scale(1.08)', opacity: '1' },
          '100%': { transform: 'scale(1)' },
        },
      },
      animation: {
        drift: 'drift 18s ease-in-out infinite',
        'drift-reverse': 'drift-reverse 22s ease-in-out infinite',
        twinkle: 'twinkle 4s ease-in-out infinite',
        shine: 'shine 3.5s ease-in-out infinite',
        shake: 'shake 0.4s ease-in-out',
        pop: 'pop 0.35s ease-out both',
        slam: 'slam 0.6s cubic-bezier(0.2, 0.8, 0.3, 1) both',
        'fade-in': 'fade-in 0.5s ease-out both',
      },
      boxShadow: {
        'glow-gold': '0 0 0 2px rgba(255, 210, 77, 0.55), 0 0 32px rgba(255, 194, 26, 0.45)',
        'glow-green': '0 0 0 2px rgba(74, 222, 128, 0.7), 0 0 36px rgba(34, 197, 94, 0.55)',
        'glow-red': '0 0 0 2px rgba(248, 113, 113, 0.7), 0 0 36px rgba(239, 68, 68, 0.5)',
        panel: '0 20px 60px -20px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic':
          'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
      },
    },
  },
  plugins: [],
}
