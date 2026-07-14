/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Design-system tokens — mirrored from src/styles/tokens.css
        base: '#12141A',
        panel: '#1B1E27',
        panelAlt: '#232734',
        border: '#2A2E3B',
        text: '#E7E5E0',
        muted: '#8B8F9B',
        accent: '#E8A33D',
        accentDim: '#B67C22',
        success: '#2DD4BF',
        danger: '#F0533D',
        dangerDim: '#8A2F20',
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        micro: ['10px', { lineHeight: '14px', letterSpacing: '0.04em' }],
      },
      boxShadow: {
        panel: '0 1px 0 0 #2A2E3B inset',
        glowAccent: '0 0 24px -6px rgba(232, 163, 61, 0.55)',
        glowDanger: '0 0 24px -6px rgba(240, 83, 61, 0.6)',
      },
      keyframes: {
        breathe: {
          '0%, 100%': { transform: 'scale(1)', opacity: '0.85' },
          '50%': { transform: 'scale(1.06)', opacity: '1' },
        },
        pulseNode: {
          '0%, 100%': { opacity: '0.55' },
          '50%': { opacity: '1' },
        },
      },
      animation: {
        breathe: 'breathe 3.8s ease-in-out infinite',
        pulseNode: 'pulseNode 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
