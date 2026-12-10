// CleanSpot Environmental Design System Tokens
// Grounded mineral neutrals + botanical moss & river teal accents (accessible contrast on light and dark surfaces)

export const DESIGN_TOKENS = {
  colors: {
    brand: {
      forest900: '#0B241B',
      forest700: '#144533',
      emerald600: '#1D7A57',
      emerald500: '#279B6E',
      mint100: '#DFF5EA',
    },
    surface: {
      canvas: '#F6F8F6',
      card: '#FFFFFF',
      elevated: '#EEF3EF',
      darkCanvas: '#0A1410',
      darkCard: '#111F19',
    },
    text: {
      primary: '#102019',
      secondary: '#455A50',
      muted: '#6C8076',
      inverse: '#F6FAF7',
    },
    severity: {
      low: '#2A8C68',
      medium: '#D98218',
      high: '#D94826',
      critical: '#A8182E',
    },
    status: {
      verified: '#1D7A57',
      pending: '#B57414',
      disputed: '#B83A2D',
      neutral: '#5B6D65',
    },
    border: {
      subtle: '#DCE5DF',
      strong: '#B7C7BE',
    },
  },
  typography: {
    fontSans: '"Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif',
    fontMono: '"JetBrains Mono", ui-monospace, monospace',
    scale: {
      xs: '0.75rem',
      sm: '0.875rem',
      base: '1rem',
      lg: '1.125rem',
      xl: '1.375rem',
      '2xl': '1.75rem',
      '3xl': '2.25rem',
    },
  },
  radii: {
    sm: '8px',
    md: '12px',
    lg: '18px',
    pill: '999px',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
} as const;
