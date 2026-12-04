import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { AppLogo } from './AppLogo';
import { COLORS } from '../theme/colors';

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
  onOpenProUpgrade,
  onOpenProfile,
}) => {
  const { width } = useWindowDimensions();
  const isCompact = width < 380;
  const avatarLetter = (userName?.charAt(0) || 'G').toUpperCase();

  return (
    <View style={[styles.container, isCompact && { paddingHorizontal: 14 }]}>
      {/* Top App Bar */}
      <View style={styles.topRow}>
        <View style={[styles.brandRow, { flex: 1, flexShrink: 1, marginRight: 8 }]}>
          <AppLogo size={isCompact ? 30 : 34} />
          <View style={styles.titleRow}>
            <Text style={[styles.titleMain, isCompact && { fontSize: 18 }]} numberOfLines={1}>
              Omni
            </Text>
            <Text style={[styles.titleAccent, isCompact && { fontSize: 18 }]} numberOfLines={1}>
              Saver
            </Text>
            {isPro ? (
              <TouchableOpacity
                testID="header-vip-pro-badge"
                style={styles.activeVipBtn}
                onPress={onOpenProUpgrade}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={['#F59E0B', '#D97706', '#92400E']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.activeVipGradient}
                >
                  <MaterialCommunityIcons name="crown" size={10} color="#FFFBEB" />
                  <Text style={styles.activeVipText}>VIP</Text>
                </LinearGradient>
              </TouchableOpacity>
            ) : onOpenProUpgrade ? (
              <TouchableOpacity
                testID="header-go-pro-btn"
                style={styles.freePill}
                onPress={onOpenProUpgrade}
                activeOpacity={0.8}
              >
                <Text style={styles.freePillText}>FREE</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        <View style={[styles.actionsRow, isCompact && { gap: 6 }]}>
          {activeDownloadsCount > 0 && onOpenDownloads && (
            <TouchableOpacity
              testID="header-active-downloads-pill"
              style={[styles.activeQueuePill, isCompact && { paddingHorizontal: 8, paddingVertical: 6 }]}
              onPress={onOpenDownloads}
              activeOpacity={0.8}
            >
              <View style={styles.pulseDot} />
              <Text style={styles.activeQueueText}>
                {isCompact ? `${activeDownloadsCount} DL` : `${activeDownloadsCount} active`}
              </Text>
            </TouchableOpacity>
          )}

          {onOpenUpdate && (!isCompact || activeDownloadsCount === 0 || hasUpdate) && (
            <TouchableOpacity
              testID="header-update-btn"
              style={[
                styles.iconButton,
                isCompact && { width: 34, height: 34, borderRadius: 10 },
                hasUpdate && styles.iconButtonActive,
              ]}
              onPress={onOpenUpdate}
              activeOpacity={0.7}
            >
              <Ionicons
                name={hasUpdate ? 'cloud-download' : 'sync-outline'}
                size={isCompact ? 15 : 16}
                color={hasUpdate ? COLORS.accentPrimary : COLORS.textSecondary}
              />
              {hasUpdate && <View style={styles.updateDot} />}
            </TouchableOpacity>
          )}

          {(!isCompact || activeDownloadsCount === 0) && (
            <TouchableOpacity
              testID="header-howto-btn"
              style={[styles.iconButton, isCompact && { width: 34, height: 34, borderRadius: 10 }]}
              onPress={onOpenHowTo}
              activeOpacity={0.7}
            >
              <Feather name="help-circle" size={isCompact ? 15 : 16} color={COLORS.textSecondary} />
            </TouchableOpacity>
          )}

          {onOpenProfile && (
            <TouchableOpacity
              testID="header-profile-btn"
              style={[
                styles.iconButton,
                isCompact && { width: 34, height: 34, borderRadius: 10 },
                isPro && { borderColor: 'rgba(245, 158, 11, 0.4)', backgroundColor: 'rgba(245, 158, 11, 0.08)' },
              ]}
              onPress={onOpenProfile}
              activeOpacity={0.7}
            >
              {isPro ? (
                <MaterialCommunityIcons name="crown" size={15} color="#FBBF24" />
              ) : (
                <LinearGradient
                  colors={['#3B82F6', '#1D4ED8']}
                  style={styles.headerAvatarCircle}
                >
                  <Text style={styles.headerAvatarText}>{avatarLetter}</Text>
                </LinearGradient>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: COLORS.bg,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleMain: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  titleAccent: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.accentPrimary,
    letterSpacing: -0.4,
  },
  freePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  freePillText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.6,
  },
  headerAvatarCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  obsidianProPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#18140E',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.55)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
  },
  obsidianProText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FDE68A',
    letterSpacing: 0.6,
  },
  activeVipBtn: {
    borderRadius: 8,
    overflow: 'hidden',
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 3,
  },
  activeVipGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  activeVipText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#FFFBEB',
    letterSpacing: 0.6,
  },
  subtitleText: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '500',
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  activeQueuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.accentPrimary,
  },
  activeQueueText: {
    color: COLORS.accentPrimary,
    fontSize: 11.5,
    fontWeight: '800',
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  iconButtonActive: {
    borderColor: COLORS.accentPrimary,
    backgroundColor: COLORS.accentSoft,
  },
  updateDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.accentPrimary,
  },
  segmentedContainer: {
    flexDirection: 'row',
    backgroundColor: COLORS.cardBg,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 11,
    gap: 7,
  },
  segmentItemActive: {
    backgroundColor: COLORS.cardBgElevated,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  segmentTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  countBadge: {
    backgroundColor: COLORS.accentPrimary,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
    marginLeft: 3,
  },
  countBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
});
