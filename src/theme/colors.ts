// OmniSaver Design System
// Research-backed premium dark theme: deep ink-navy tonal surfaces (Material 3
// surface-container hierarchy), one indigo-to-violet signature gradient for primary
// actions, and restrained champagne gold only for Pro. Color roles are paired
// for contrast: light text on tonal surfaces, white on the deep primary
// gradient, and dark text on gold/amber fills.

export const COLORS = {
  // Tonal surface hierarchy (never pure black; cards lift by tone, not glow)
  bg: '#070B14',
  surface: '#0B1220',
  cardBg: '#121A2A',
  cardBgLight: '#162033',
  cardBgElevated: '#1D2A42',
  cardBorder: 'rgba(255, 255, 255, 0.08)',
  cardBorderLight: 'rgba(255, 255, 255, 0.14)',
  cardBorderActive: 'rgba(34, 211, 238, 0.50)',

  // Typography hierarchy (secondary/muted keep AA contrast on card surfaces)
  textPrimary: '#F5F8FC',
  textSecondary: '#B9C6D6',
  textMuted: '#93A5BB',

  // Signature cyan accent (icons, active states, links on dark surfaces)
  accentPrimary: '#22D3EE',
  accentDark: '#0891B2',
  accentLight: '#67E8F9',
  accentSoft: 'rgba(34, 211, 238, 0.12)',
  accentBorder: 'rgba(34, 211, 238, 0.30)',
  onAccent: '#06202B',

  // Secondary blue + Pro gold (gold is an accent, never a large fill)
  secondary: '#A78BFA',
  secondarySoft: 'rgba(167, 139, 250, 0.12)',
  gold: '#E8C87A',
  goldSoft: 'rgba(232, 200, 122, 0.12)',
  goldBorder: 'rgba(232, 200, 122, 0.32)',
  onGold: '#241A05',

  // Gradient presets (deep enough for white label text)
  gradientPrimary: ['#4F46E5', '#7C3AED'] as const,
  gradientIndigo: ['#6366F1', '#8B5CF6'] as const,
  gradientCard: ['#162033', '#101827'] as const,
  gradientCardElevated: ['#1D2A42', '#162033'] as const,
  gradientPro: ['#2A2416', '#121A2A'] as const,

  // Status indicators
  success: '#34D399',
  successSoft: 'rgba(52, 211, 153, 0.14)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251, 191, 36, 0.14)',
  danger: '#FB7185',
  dangerSoft: 'rgba(251, 113, 133, 0.14)',
  info: '#38BDF8',
  infoSoft: 'rgba(56, 189, 248, 0.14)',

  // Platform identity colors & gradients (brand hues, slightly muted)
  tiktok: '#22D3EE',
  tiktokCyan: '#22D3EE',
  tiktokGradient: ['#22D3EE', '#38BDF8'] as const,
  instagram: '#E1306C',
  instagramPurple: '#C13584',
  instagramGradient: ['#F58529', '#DD2A7B', '#8134AF'] as const,
  youtube: '#FF4D4D',
  youtubeDark: '#CC0000',
  youtubeGradient: ['#FF4D4D', '#B30000'] as const,
  pinterest: '#E60023',
  pinterestDark: '#AD081B',
  pinterestGradient: ['#E60023', '#BD081C'] as const,
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADIUS = {
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  pill: 999,
} as const;

export const TYPE = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: '800' as const, letterSpacing: -0.5 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '800' as const, letterSpacing: -0.35 },
  sectionTitle: { fontSize: 16.5, lineHeight: 22, fontWeight: '700' as const, letterSpacing: -0.2 },
  body: { fontSize: 14, lineHeight: 20, fontWeight: '500' as const },
  bodySmall: { fontSize: 12.5, lineHeight: 17, fontWeight: '500' as const },
  caption: { fontSize: 11.5, lineHeight: 15, fontWeight: '600' as const },
  label: { fontSize: 11, lineHeight: 14, fontWeight: '800' as const, letterSpacing: 0.7 },
} as const;

export const SHADOWS = {
  card: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.20,
    shadowRadius: 14,
    elevation: 4,
  },
  floating: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.30,
    shadowRadius: 20,
    elevation: 8,
  },
} as const;

export const TOUCH_TARGET = 44;
