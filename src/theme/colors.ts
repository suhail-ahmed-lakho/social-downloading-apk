// OmniSaver design tokens — same system as looknow.cyou.
// Light: #FAFAF8 bg, white surface, #171717 text, teal #0F766E accent.
// Dark: #0A0A0A bg, #171717 surface, #FAFAFA text, teal #14B8A6 accent.
// One accent, hairline borders, no gradients/glows.

export const DARK_COLORS = {
  bg: '#0A0A0A',
  surface: '#171717',
  cardBg: '#171717',
  cardBgLight: '#1C1C1C',
  cardBgElevated: '#262626',
  cardBorder: '#262626',
  cardBorderLight: '#404040',
  cardBorderActive: 'rgba(20, 184, 166, 0.55)',
  textPrimary: '#FAFAFA',
  textSecondary: '#D4D4D4',
  textMuted: '#A3A3A3',
  accentPrimary: '#14B8A6',
  accentDark: '#0F766E',
  accentLight: '#5EEAD4',
  accentSoft: 'rgba(20, 184, 166, 0.12)',
  accentBorder: 'rgba(20, 184, 166, 0.35)',
  onAccent: '#FFFFFF',
  secondary: '#14B8A6',
  secondarySoft: 'rgba(20, 184, 166, 0.12)',
  gold: '#F59E0B',
  goldSoft: 'rgba(245, 158, 11, 0.12)',
  goldBorder: 'rgba(245, 158, 11, 0.35)',
  onGold: '#1C1005',
  // Solid fills (same-color pairs): no gradient look anywhere.
  gradientPrimary: ['#0F766E', '#0F766E'] as readonly [string, string],
  gradientIndigo: ['#0F766E', '#0F766E'] as readonly [string, string],
  gradientCard: ['#171717', '#171717'] as readonly [string, string],
  gradientCardElevated: ['#1C1C1C', '#1C1C1C'] as readonly [string, string],
  gradientPro: ['#1C1C1C', '#171717'] as readonly [string, string],
  success: '#34D399',
  successSoft: 'rgba(52, 211, 153, 0.12)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251, 191, 36, 0.12)',
  danger: '#FB7185',
  dangerSoft: 'rgba(251, 113, 133, 0.12)',
  info: '#38BDF8',
  infoSoft: 'rgba(56, 189, 248, 0.12)',
  tiktok: '#14B8A6',
  tiktokCyan: '#14B8A6',
  tiktokGradient: ['#171717', '#171717'] as readonly [string, string],
  instagram: '#E1306C',
  instagramPurple: '#C13584',
  instagramGradient: ['#E1306C', '#E1306C'] as readonly [string, string],
  youtube: '#FF4D4D',
  youtubeDark: '#CC0000',
  youtubeGradient: ['#CC0000', '#CC0000'] as readonly [string, string],
  pinterest: '#E60023',
  pinterestDark: '#AD081B',
  pinterestGradient: ['#E60023', '#E60023'] as readonly [string, string],
};

export type ThemeMode = 'dark' | 'light';
export type ThemeColors = typeof DARK_COLORS;

// Same design tokens as looknow.cyou: light neutral, one teal accent.
export const LIGHT_COLORS: ThemeColors = {
  ...DARK_COLORS,
  bg: '#FAFAF8',
  surface: '#FFFFFF',
  cardBg: '#FFFFFF',
  cardBgLight: '#F4F4F2',
  cardBgElevated: '#F4F4F2',
  cardBorder: '#E5E5E0',
  cardBorderLight: '#D4D4D0',
  cardBorderActive: 'rgba(15, 118, 110, 0.55)',
  textPrimary: '#171717',
  textSecondary: '#404040',
  textMuted: '#737373',
  accentPrimary: '#0F766E',
  accentDark: '#115E59',
  accentLight: '#115E59',
  accentSoft: 'rgba(15, 118, 110, 0.08)',
  accentBorder: 'rgba(15, 118, 110, 0.30)',
  secondary: '#0F766E',
  secondarySoft: 'rgba(15, 118, 110, 0.08)',
  gold: '#B45309',
  goldSoft: 'rgba(180, 83, 9, 0.10)',
  goldBorder: 'rgba(180, 83, 9, 0.35)',
  onGold: '#FFFBEB',
  gradientCard: ['#FFFFFF', '#FFFFFF'],
  gradientCardElevated: ['#F4F4F2', '#F4F4F2'],
  gradientPro: ['#FFFBEB', '#FFFFFF'],
  success: '#047857',
  successSoft: 'rgba(4, 120, 87, 0.10)',
  warning: '#B45309',
  warningSoft: 'rgba(180, 83, 9, 0.10)',
  danger: '#BE123C',
  dangerSoft: 'rgba(190, 18, 60, 0.08)',
  info: '#0369A1',
  infoSoft: 'rgba(3, 105, 161, 0.08)',
  tiktok: '#0F766E',
  tiktokCyan: '#0F766E',
  tiktokGradient: ['#171717', '#171717'],
};

// Live palette read by every component. Mutated in place on theme change,
// then registered style factories rebuild their StyleSheets and the app
// tree remounts, so the whole UI repaints in the new theme.
export const COLORS: ThemeColors = { ...DARK_COLORS };

const styleFactories = new Set<() => void>();

export function registerThemeStyles(factory: () => void): void {
  styleFactories.add(factory);
}

export function applyThemeColors(mode: ThemeMode): void {
  Object.assign(COLORS, mode === 'light' ? LIGHT_COLORS : DARK_COLORS);
  styleFactories.forEach((factory) => factory());
}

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
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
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
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 4,
  },
  floating: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 8,
  },
} as const;

export const TOUCH_TARGET = 44;
