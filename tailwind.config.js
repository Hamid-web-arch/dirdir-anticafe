// Rəng və şrift dəyərləri src/index.css-dəki :root dəyişənlərindən gəlir —
// dəyişiklik üçün orada redaktə et, bura toxunmağa ehtiyac yoxdur.

// CSS dəyişənini Tailwind rənginə çevirir; bg-ink/10 kimi şəffaflıq modifikatorları da işləyir.
const token = (name) => `color-mix(in srgb, var(${name}) calc(<alpha-value> * 100%), transparent)`

const family = (name) => ({
  DEFAULT: token(name),
  soft: token(`${name}-soft`),
  deep: token(`${name}-deep`),
})

const medal = (name) => ({
  DEFAULT: token(`${name}-ring`),
  soft: token(`${name}-soft`),
  deep: token(`${name}-deep`),
})

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  // dark: variantı <html data-theme="dark"> olanda işləyir (src/theme/ThemeContext.jsx)
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: token('--color-bg'),
        card: token('--color-card'),
        ink: token('--color-ink'),
        inkdim: token('--color-inkdim'),
        night: token('--color-night'),
        primary: token('--color-primary'),
        accent: token('--color-accent'),
        brand: {
          pink: family('--brand-pink'),
          purple: family('--brand-purple'),
          yellow: family('--brand-yellow'),
          teal: family('--brand-teal'),
          orange: family('--brand-orange'),
          cyan: family('--brand-cyan'),
        },
        medal: {
          gold: medal('--medal-gold'),
          silver: medal('--medal-silver'),
          bronze: medal('--medal-bronze'),
        },
      },
      fontFamily: {
        display: 'var(--font-display)',
        body: 'var(--font-body)',
      },
      boxShadow: {
        cta: '0 8px 20px color-mix(in srgb, var(--color-primary) 35%, transparent)',
        'cta-hover': '0 12px 26px color-mix(in srgb, var(--color-primary) 45%, transparent)',
        lift: '0 14px 30px color-mix(in srgb, var(--color-ink) 10%, transparent)',
      },
      dropShadow: {
        soft: '0 6px 14px color-mix(in srgb, var(--color-ink) 25%, transparent)',
      },
      animation: {
        'spin-slow': 'spin 26s linear infinite',
        blob: 'blob 12s ease-in-out infinite',
        progress: 'progress linear forwards',
        wiggle: 'wiggle 2.6s ease-in-out infinite',
        steam: 'steam 1.8s ease-out infinite',
        'float-up': 'float-up 0.7s ease-out forwards',
        bob: 'bob 2.8s ease-in-out infinite',
        eat: 'eat 0.55s ease-in forwards',
        print: 'print 1.6s steps(14, end)',
        burst: 'burst 1.4s cubic-bezier(0.1, 0.8, 0.3, 1) forwards',
        pop: 'pop 0.3s ease-out',
        stamp: 'stamp 0.35s ease-in',
      },
      keyframes: {
        wiggle: {
          '0%, 60%, 100%': { transform: 'none' },
          '70%': { transform: 'translateY(-7px) rotate(-10deg)' },
          '80%': { transform: 'translateY(0) rotate(8deg)' },
          '90%': { transform: 'translateY(-3px) rotate(-4deg)' },
        },
        steam: {
          '0%': { transform: 'translateY(6px) scaleY(0.6)', opacity: '0' },
          '40%': { opacity: '1' },
          '100%': { transform: 'translateY(-14px) scaleY(1.3)', opacity: '0' },
        },
        'float-up': {
          from: { transform: 'translateY(0)', opacity: '1' },
          to: { transform: 'translateY(-42px) scale(1.2)', opacity: '0' },
        },
        bob: {
          '0%, 100%': { transform: 'translateY(0) rotate(-4deg)' },
          '50%': { transform: 'translateY(-4px) rotate(4deg)' },
        },
        eat: {
          '0%': { transform: 'scale(1)' },
          '30%': { transform: 'scale(1.4) rotate(-12deg)' },
          '100%': { transform: 'scale(0) rotate(40deg)' },
        },
        print: {
          from: { transform: 'translateY(-100%)' },
          to: { transform: 'none' },
        },
        burst: {
          from: { transform: 'translate(-50%, -50%) scale(0.3)', opacity: '1' },
          '70%': { opacity: '1' },
          to: { transform: 'translate(calc(-50% + var(--x)), calc(-50% + var(--y) + 60px)) rotate(var(--turn)) scale(1.1)', opacity: '0' },
        },
        pop: {
          '0%': { transform: 'scale(0.6)' },
          '60%': { transform: 'scale(1.3)' },
          '100%': { transform: 'scale(1)' },
        },
        // Son kadr yoxdur — elementin öz dönməsi və şəffaflığı qalır
        stamp: {
          from: { transform: 'scale(2.6) rotate(-30deg)', opacity: '0' },
        },
        progress: {
          from: { width: '0%' },
          to: { width: '100%' },
        },
        blob: {
          '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
          '50%': { transform: 'translate(20px, -15px) scale(1.05)' },
        },
      },
    },
  },
  plugins: [],
}
