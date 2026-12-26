/** @type {import('tailwindcss').Config} */
export default {
  // Phones keep :hover stuck on after a tap; only apply it where a pointer can hover.
  future: { hoverOnlyWhenSupported: true },
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Petrol — the one brand accent. Deliberately not red, amber or green,
        // which carry unpaid / deposit / paid meaning across the app.
        primary:           '#0B5E78',
        'primary-deep':    '#084A5F',
        'on-primary':      '#ffffff',
        // Apple's neutral greys: grouped background, white cards, hairline separators.
        ink:               '#1C1C1E',
        body:              '#2C2C2E',
        charcoal:          '#3A3A3C',
        mute:              '#636368',
        ash:               '#6C6C70',
        stone:             '#AEAEB2',
        'on-dark':         '#F5F5F7',
        'on-dark-mute':    'rgba(245,245,247,0.72)',
        canvas:            '#F2F2F7',
        'surface-bone':    '#E9E9ED',
        'surface-card':    '#ffffff',
        'surface-dark':    '#2C2C2E',
        'surface-deep':    '#1C1C1E',
        // Opaque so opacity modifiers (border-hairline/50) lighten it as expected.
        hairline:          '#E0E0E5',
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
        full: '9999px',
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
