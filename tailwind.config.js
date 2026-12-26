/** @type {import('tailwindcss').Config} */
export default {
  // Phones keep :hover stuck on after a tap; only apply it where a pointer can hover.
  future: { hoverOnlyWhenSupported: true },
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  // Built from a variable in ui.jsx, so Tailwind cannot see these names in the code.
  safelist: ['blue', 'indigo', 'purple', 'teal', 'green', 'orange', 'red', 'pink', 'gray'].map(c => `tone-${c}`),
  theme: {
    extend: {
      colors: {
        // Apple's system blue, a shade darker so white text on it stays easy to read.
        // The one accent for actions and progress. Deliberately not red, amber or green,
        // which carry unpaid / deposit / paid meaning across the app.
        primary:           '#0068D6',
        'primary-deep':    '#0055B3',
        'on-primary':      '#ffffff',
        // Apple's neutral greys: grouped background, white cards, hairline separators.
        ink:               '#1D1D1F',
        body:              '#2C2C2E',
        charcoal:          '#424245',
        mute:              '#67676C',
        ash:               '#6A6A6F',
        stone:             '#AEAEB2',
        'on-dark':         '#F5F5F7',
        'on-dark-mute':    'rgba(245,245,247,0.72)',
        canvas:            '#F5F5F7',
        'surface-bone':    '#EDEDF0',
        'surface-card':    '#ffffff',
        'surface-dark':    '#2C2C2E',
        'surface-deep':    '#1C1C1E',
        // Opaque so opacity modifiers (border-hairline/50) lighten it as expected.
        hairline:          '#E5E5EA',
        'hairline-strong': '#1C1C1E',
        'divider-dark':    'rgba(245,245,247,0.14)',
        'badge-success':   '#146C45',
        warn:              '#B45309',
        ok:                '#146C45',
      },
      borderRadius: {
        sm:   '6px',
        md:   '10px',
        lg:   '16px',
        xl:   '14px',
        '2xl': '22px',
        full: '9999px',
      },
      boxShadow: {
        card: '0 1px 2px rgb(0 0 0 / .04), 0 8px 24px rgb(29 29 31 / .06)',
        thumb: '0 1px 2px rgb(0 0 0 / .08), 0 3px 8px rgb(0 0 0 / .1)',
      },
      // iOS text sizes: footnote 13, subheadline 15, body 17.
      fontSize: {
        xs:   ['0.8125rem', { lineHeight: '1.125rem' }],
        sm:   ['0.9375rem', { lineHeight: '1.3125rem' }],
        base: ['1.0625rem', { lineHeight: '1.5rem' }],
      },
      fontFamily: {
        // The phone's own font (San Francisco on Apple, Roboto on Android): nothing to download.
        display: ['-apple-system', 'BlinkMacSystemFont', 'system-ui', '"Segoe UI"', 'Roboto', 'sans-serif'],
        sans:    ['-apple-system', 'BlinkMacSystemFont', 'system-ui', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono:    ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', '"Liberation Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
}
