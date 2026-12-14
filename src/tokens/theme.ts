export const tokens = {
  colors: {
    bg: {
      DEFAULT: '#F4F4F6',
      secondary: '#ECECEF',
    },
    surface: {
      DEFAULT: '#FFFFFF',
      elevated: '#F6F5FA',
    },
    hero: {
      DEFAULT: '#211F26',
      elevated: '#2F2C36',
      pill: '#34313C',
    },
    primary: {
      DEFAULT: '#5D3EC1',
      hover: '#4D30AB',
      pastel: '#CBB6F8',
      subtle: '#EFEAFE',
    },
    success: {
      DEFAULT: '#1F6F3A',
      pastel: '#D3E7CE',
      subtle: '#E5F2E2',
    },
    warning: {
      DEFAULT: '#9E5116',
      pastel: '#FBE3D3',
      subtle: '#FDEEE4',
    },
    danger: {
      DEFAULT: '#C42E2A',
      pastel: '#FBDAD8',
      subtle: '#FCE9E8',
    },
    info: {
      DEFAULT: '#166494',
      pastel: '#CBEAFB',
      subtle: '#E4F4FD',
    },
    text: {
      primary: '#18171D',
      secondary: '#52505A',
      muted: '#74727E',
    },
    border: {
      DEFAULT: 'rgba(24, 23, 29, 0.08)',
      subtle: 'rgba(24, 23, 29, 0.05)',
      hover: 'rgba(93, 62, 193, 0.35)',
    },
  },
  typography: {
    fontFamily: {
      base: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
      display: "'Plus Jakarta Sans', system-ui, sans-serif",
    },
    fontSize: {
      pageTitle: { desktop: '32px', tablet: '28px', mobile: '24px', weight: '700' },
      sectionTitle: { size: '18-20px', weight: '600' },
      statNumber: { size: '28-40px', weight: '700' },
      body: '14-16px',
      label: '12-14px',
      muted: '12-13px',
    },
  },
  spacing: {
    1: '4px',
    2: '8px',
    3: '12px',
    4: '16px',
    5: '20px',
    6: '24px',
    7: '32px',
    8: '40px',
    9: '48px',
    10: '64px',
  },
  radius: {
    sm: '10px',
    md: '12px',
    lg: '18px',
    xl: '22px',
    pill: '9999px',
  },
  shadows: {
    sm: '0 2px 10px rgba(20, 18, 30, 0.04)',
    md: '0 8px 24px rgba(20, 18, 30, 0.06)',
    lg: '0 16px 40px rgba(20, 18, 30, 0.10)',
  },
} as const;
