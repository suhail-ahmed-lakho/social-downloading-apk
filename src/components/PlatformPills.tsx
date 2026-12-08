import React from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS, RADIUS, SPACING, TOUCH_TARGET, registerThemeStyles } from '../theme/colors';
import { PlatformType } from '../types';

interface PlatformPillsProps {
  selectedPlatform: PlatformType | 'all';
  onSelect: (platform: PlatformType | 'all') => void;
}

export const PlatformPills: React.FC<PlatformPillsProps> = ({
  selectedPlatform,
  onSelect,
}) => {
  const platforms = [
    {
      id: 'all' as const,
      label: 'All Sites',
      iconName: 'layers-outline',
      isIonicons: true,
      badge: 'Auto',
      accentColor: COLORS.accentPrimary,
    },
    {
      id: 'youtube_music' as const,
      label: 'YT Songs',
      iconName: 'musical-notes',
      isIonicons: true,
      badge: 'MP3',
      accentColor: COLORS.info,
    },
    {
      id: 'youtube' as const,
      label: 'YouTube',
      iconName: 'youtube',
      isIonicons: false,
      badge: '4K/HD',
      accentColor: COLORS.youtubeDark,
    },
    {
      id: 'tiktok' as const,
      label: 'TikTok',
      iconName: 'tiktok',
      isIonicons: false,
      badge: 'No Mark',
      accentColor: COLORS.tiktok,
    },
    {
      id: 'instagram' as const,
      label: 'Instagram',
      iconName: 'instagram',
      isIonicons: false,
      badge: 'Reels',
      accentColor: COLORS.instagramPurple,
    },
    {
      id: 'pinterest' as const,
      label: 'Pinterest',
      iconName: 'pinterest',
      isIonicons: false,
      badge: 'Pins/HD',
      accentColor: COLORS.pinterest || '#E60023',
    },
  ];

  const handleSelect = async (id: PlatformType | 'all') => {
    try {
      await Haptics.selectionAsync();
    } catch {}
    onSelect(id);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollRow}
      >
        {platforms.map((p) => {
          const isSelected = selectedPlatform === p.id;
          const iconColor = isSelected ? p.accentColor : COLORS.textMuted;

          return (
            <Pressable
              key={p.id}
              style={[
                styles.pill,
                isSelected && styles.pillSelected,
              ]}
              onPress={() => handleSelect(p.id)}
              accessibilityRole="button"
              accessibilityLabel={`${p.label} platform`}
              accessibilityState={{ selected: isSelected }}
            >
              <View style={styles.pillIcon}>
                {p.isIonicons ? (
                  <Ionicons name={p.iconName as any} size={13} color={iconColor} />
                ) : (
                  <FontAwesome5 name={p.iconName} size={12} color={iconColor} />
                )}
              </View>
              <Text
                style={[
                  styles.pillText,
                  isSelected && styles.pillTextSelected,
                ]}
              >
                {p.label}
              </Text>
              <View
                style={[
                  styles.badge,
                  isSelected ? { backgroundColor: `${p.accentColor}25` } : styles.badgeDefault,
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    isSelected ? { color: p.accentColor } : styles.badgeTextDefault,
                  ]}
                >
                  {p.badge}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

const createStyles = () => StyleSheet.create({
  container: {
    // Bottom margin trimmed by the scroll row's vertical padding below,
    // so overall spacing to the download card stays the same.
    marginBottom: SPACING.sm,
  },
  scrollRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingLeft: SPACING.xl,
    paddingRight: SPACING.xxl,
    // Vertical room inside the ScrollView so the selected pill's shadow /
    // elevation is not clipped at the row's top and bottom edges.
    paddingVertical: SPACING.sm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    gap: 6,
  },
  pillSelected: {
    backgroundColor: COLORS.cardBgElevated,
    // Theme-aware active border (the old white border vanished in light
    // mode, making the pill look cropped at the bottom).
    borderColor: COLORS.cardBorderActive,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  pillIcon: {
    marginRight: 1,
  },
  pillText: {
    fontSize: 13,
    lineHeight: 17,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  pillTextSelected: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  badgeDefault: {
    backgroundColor: COLORS.cardBgLight,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  badgeTextDefault: {
    color: COLORS.textMuted,
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});
