/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      // Cute, familiar theme: cream paper, the game's violet, and classic
      // quiz colors for the answer options.
      colors: {
        ink: { DEFAULT: '#2e2a4f', soft: '#6b6690' },
        cream: '#fff8ee',
        option: {
          a: '#ff6b81', // coral
          'a-edge': '#e0435d',
          b: '#4dabf7', // sky
          'b-edge': '#1c7ed6',
          c: '#fcc419', // sunny
          'c-edge': '#e8a200',
          d: '#38d9a9', // mint
          'd-edge': '#0ca678',
        },
      },
      fontFamily: {
        display: ['var(--font-display)', 'ui-rounded', 'system-ui', 'sans-serif'],
        sans: ['var(--font-body)', 'ui-rounded', 'system-ui', 'sans-serif'],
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
        bob: {
          '0%, 100%': { transform: 'translateY(0) rotate(0deg)' },
          '50%': { transform: 'translateY(-14px) rotate(6deg)' },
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
        bob: 'bob 6s ease-in-out infinite',
        shake: 'shake 0.4s ease-in-out',
        pop: 'pop 0.35s ease-out both',
        slam: 'slam 0.6s cubic-bezier(0.2, 0.8, 0.3, 1) both',
        'fade-in': 'fade-in 0.5s ease-out both',
      },
      boxShadow: {
        // Soft "sticker" depth for cards.
        card: '0 6px 0 #ebe5ff, 0 18px 40px -22px rgba(91, 70, 190, 0.45)',
        soft: '0 4px 0 rgba(46, 42, 79, 0.08), 0 10px 24px -14px rgba(46, 42, 79, 0.25)',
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
