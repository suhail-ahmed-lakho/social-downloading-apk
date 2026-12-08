import React from 'react';
import { Platform, StyleSheet, Text, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS, RADIUS, SPACING, registerThemeStyles } from '../theme/colors';

export type AppTab = 'download' | 'queue' | 'history' | 'rewards' | 'alerts';

interface BottomNavBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  activeDownloadsCount: number;
  pausedDownloadsCount: number;
  historyCount: number;
  unreadAlertsCount: number;
  notificationsDenied: boolean;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  onTabChange,
  activeDownloadsCount,
  pausedDownloadsCount,
  historyCount,
  unreadAlertsCount,
  notificationsDenied,
}) => {
  const insets = useSafeAreaInsets();
  const queueBadgeCount = activeDownloadsCount + pausedDownloadsCount;

  const tabs: {
    key: AppTab;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    activeIcon: keyof typeof Ionicons.glyphMap;
    badgeCount?: number;
    badgeTone?: 'accent' | 'warning' | 'neutral';
    dotWarning?: boolean;
  }[] = [
    {
      key: 'download',
      label: 'Home',
      icon: 'home-outline',
      activeIcon: 'home',
    },
    {
      key: 'queue',
      label: 'Downloads',
      icon: 'cloud-download-outline',
      activeIcon: 'cloud-download',
      badgeCount: queueBadgeCount,
      badgeTone: activeDownloadsCount > 0 ? 'accent' : 'warning',
    },
    {
      key: 'history',
      label: 'Saved',
      icon: 'folder-open-outline',
      activeIcon: 'folder-open',
      badgeCount: historyCount,
      badgeTone: 'neutral',
    },
    {
      key: 'rewards',
      label: 'Rewards',
      icon: 'gift-outline',
      activeIcon: 'gift',
    },
    {
      key: 'alerts',
      label: 'Alerts',
      icon: 'notifications-outline',
      activeIcon: 'notifications',
      badgeCount: unreadAlertsCount,
      badgeTone: 'accent',
      dotWarning: notificationsDenied && unreadAlertsCount === 0,
    },
  ];

  const handlePress = async (tab: AppTab) => {
    try {
      await Haptics.selectionAsync();
    } catch {}
    onTabChange(tab);
  };

  return (
    <View
      style={[styles.dockWrapper, { paddingBottom: Math.max(insets.bottom, Platform.OS === 'ios' ? 18 : 10) }]}
      testID="bottom-nav-bar"
    >
      <View style={styles.dockInner}>
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              testID={`nav-tab-${tab.key}`}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: isActive }}
              onPress={() => void handlePress(tab.key)}
              android_ripple={{ color: 'transparent' }}
              style={({ pressed }) => [
                styles.tabButton,
                pressed && styles.tabButtonPressed,
              ]}
            >
              <View style={styles.iconContainer}>
                <View
                  testID={isActive ? 'nav-active-capsule' : undefined}
                  style={[styles.iconBox, isActive && styles.iconBoxActive]}
                >
                  <Ionicons
                    name={isActive ? tab.activeIcon : tab.icon}
                    size={21}
                    color={isActive ? COLORS.accentPrimary : COLORS.textMuted}
                  />
                </View>

                {typeof tab.badgeCount === 'number' && tab.badgeCount > 0 ? (
                  <View
                    testID={`nav-badge-${tab.key}`}
                    style={[
                      styles.badge,
                      tab.badgeTone === 'accent' && styles.badgeAccent,
                      tab.badgeTone === 'warning' && styles.badgeWarning,
                      tab.badgeTone === 'neutral' && styles.badgeNeutral,
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        tab.badgeTone !== 'neutral' && styles.badgeTextDark,
                      ]}
                    >
                      {tab.badgeCount > 99 ? '99+' : tab.badgeCount}
                    </Text>
                  </View>
                ) : tab.dotWarning ? (
                  <View testID={`nav-warning-${tab.key}`} style={styles.warningDot} />
                ) : null}
              </View>

              <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]} numberOfLines={1}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const createStyles = () => StyleSheet.create({
  dockWrapper: {
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.cardBorder,
    paddingTop: SPACING.sm,
    paddingHorizontal: SPACING.sm,
  },
  dockInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    gap: SPACING.xs,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
  },
  tabButtonPressed: {
    opacity: 0.75,
  },
  iconContainer: {
    position: 'relative',
    width: 58,
    height: 32,
    marginBottom: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBox: {
    width: 56,
    height: 32,
    // Explicit 16dp radius (not 999): huge radii rendered as a square block
    // behind the active icon on some Android devices.
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'transparent',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accentBorder,
  },
  tabLabel: {
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  tabLabelActive: {
    color: COLORS.accentPrimary,
    fontWeight: '800',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: 4,
    minWidth: 17,
    height: 17,
    borderRadius: 8.5,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: COLORS.surface,
  },
  badgeAccent: {
    backgroundColor: COLORS.accentPrimary,
  },
  badgeWarning: {
    backgroundColor: COLORS.warning,
  },
  badgeNeutral: {
    backgroundColor: '#2A3A4F',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
  badgeTextDark: {
    color: COLORS.onAccent,
  },
  warningDot: {
    position: 'absolute',
    top: 0,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: COLORS.warning,
    borderWidth: 1.5,
    borderColor: COLORS.surface,
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});

