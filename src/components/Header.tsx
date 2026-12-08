import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { AppLogo } from './AppLogo';
import { IconButton, PressableSurface } from './ui';
import { COLORS, RADIUS, SPACING, TOUCH_TARGET, registerThemeStyles } from '../theme/colors';

interface HeaderProps {
  onOpenHowTo: () => void;
  hasUpdate?: boolean;
  onOpenUpdate?: () => void;
  activeDownloadsCount?: number;
  onOpenDownloads?: () => void;
  isPro?: boolean;
  userName?: string;
  onOpenProUpgrade?: () => void;
  onOpenProfile?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenHowTo,
  hasUpdate = false,
  onOpenUpdate,
  activeDownloadsCount = 0,
  onOpenDownloads,
  isPro = false,
  userName,
  onOpenProfile,
}) => {
  const { width } = useWindowDimensions();
  const isCompact = width < 380;
  const avatarLetter = (userName?.trim().charAt(0) || 'G').toUpperCase();

  return (
    <View style={[styles.container, isCompact && styles.containerCompact]}>
      <View style={styles.brandRow}>
        <AppLogo size={isCompact ? 34 : 38} />
        <View style={styles.titleBlock}>
          <Text
            style={[styles.title, isCompact && styles.titleCompact]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            accessibilityRole="header"
          >
            Omni<Text style={styles.titleAccent}>Saver</Text>
          </Text>
          {!isCompact ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              Video & audio downloader • OTA
            </Text>
          ) : null}
        </View>
      </View>

      <View style={[styles.actionsRow, isCompact && styles.actionsRowCompact]}>
        {activeDownloadsCount > 0 && onOpenDownloads ? (
          <PressableSurface
            testID="header-active-downloads-pill"
            style={styles.activeQueuePill}
            onPress={onOpenDownloads}
            accessibilityLabel={`${activeDownloadsCount} active downloads. Open downloads`}
          >
            <View style={styles.pulseDot} />
            <Text style={styles.activeQueueText}>{activeDownloadsCount}</Text>
          </PressableSurface>
        ) : null}

        {onOpenUpdate && (!isCompact || activeDownloadsCount === 0 || hasUpdate) ? (
          <IconButton
            testID="header-update-btn"
            icon={hasUpdate ? 'cloud-download-outline' : 'sync-outline'}
            label={hasUpdate ? 'App update available' : 'Check for app updates'}
            onPress={onOpenUpdate}
            active={hasUpdate}
            badge={hasUpdate}
          />
        ) : null}

        {!isCompact || activeDownloadsCount === 0 ? (
          <IconButton
            testID="header-howto-btn"
            icon="help-circle-outline"
            label="How to use OmniSaver"
            onPress={onOpenHowTo}
          />
        ) : null}

        {onOpenProfile ? (
          <PressableSurface
            testID="header-profile-btn"
            style={[styles.profileButton, isPro && styles.profileButtonPro]}
            onPress={onOpenProfile}
            accessibilityLabel="Open profile and subscription"
          >
            {isPro ? (
              <MaterialCommunityIcons name="crown" size={19} color={COLORS.gold} />
            ) : (
              <LinearGradient colors={COLORS.gradientPrimary} style={styles.avatarCircle}>
                <Text style={styles.avatarText}>{avatarLetter}</Text>
              </LinearGradient>
            )}
          </PressableSurface>
        ) : null}
      </View>
    </View>
  );
};

const createStyles = () => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    backgroundColor: COLORS.bg,
  },
  containerCompact: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm,
  },
  brandRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  titleBlock: {
    flexShrink: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 21,
    lineHeight: 25,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.45,
  },
  titleCompact: {
    fontSize: 19,
    lineHeight: 23,
  },
  titleAccent: {
    color: COLORS.accentPrimary,
  },
  subtitle: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginTop: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  actionsRowCompact: {
    gap: 6,
  },
  activeQueuePill: {
    minWidth: TOUCH_TARGET,
    height: TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.accentPrimary,
  },
  activeQueueText: {
    color: COLORS.accentPrimary,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  profileButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileButtonPro: {
    borderColor: 'rgba(251, 191, 36, 0.45)',
    backgroundColor: 'rgba(251, 191, 36, 0.10)',
  },
  avatarCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});
