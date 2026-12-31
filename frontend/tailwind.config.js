/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Instrument Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['"Source Serif 4"', 'Georgia', 'Cambria', 'serif'],
        display: ['"Source Serif 4"', 'Georgia', 'serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-elevated)',
        recessed: 'var(--bg-recessed)',
        hoverwash: 'var(--bg-hover)',
        ink: {
          primary: 'var(--ink-primary)',
          secondary: 'var(--ink-secondary)',
          muted: 'var(--ink-muted)',
        },
        line: {
          subtle: 'var(--border-subtle)',
          strong: 'var(--border-strong)',
        },
        cobalt: {
          DEFAULT: 'var(--accent)',
          hover: 'var(--accent-hover)',
          tint: 'var(--accent-tint)',
          ink: 'var(--accent-ink)',
        },
        signal: {
          ok: 'var(--status-ok)',
          okTint: 'var(--status-ok-tint)',
          warn: 'var(--status-warn)',
          warnTint: 'var(--status-warn-tint)',
          err: 'var(--status-err)',
          errTint: 'var(--status-err-tint)',
          muted: 'var(--status-muted)',
          mutedTint: 'var(--status-muted-tint)',
        },
      },
    },
  },
  plugins: [],
};
