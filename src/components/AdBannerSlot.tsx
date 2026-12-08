import React, { useState } from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING, registerThemeStyles } from '../theme/colors';
import { useProStore } from '../store/useProStore';
import { getCachedRemoteConfig } from '../services/api/backendClient';
import { getAdsSdk, getAdUnitId, useAdManager } from '../services/ads/adManager';

interface AdBannerSlotProps {
  placement: 'home' | 'saved' | 'preview';
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}

/**
 * AdMob banner (Google test ad until a real unit ID arrives via remote
 * config) above the calm Pro upsell card. On web / Expo Go the native SDK
 * is absent, so only the Pro card renders. Pro users see neither.
 */
export const AdBannerSlot: React.FC<AdBannerSlotProps> = ({ placement, style, onPress }) => {
  const pro = useProStore();
  const [bannerFailed, setBannerFailed] = useState(false);
  const { isAdSdkInitialized } = useAdManager();

  if (!pro.initialized || pro.isPro) {
    return null;
  }

  const remote = getCachedRemoteConfig();
  if (remote?.adConfig && (remote.adConfig.adsEnabled === false || remote.adConfig.bannerEnabled === false)) {
    return null;
  }

  const sdk = getAdsSdk();
  const bannerUnitId = bannerFailed || !isAdSdkInitialized ? null : getAdUnitId('banner');
  const BannerAd = sdk?.BannerAd;
  const bannerSize = sdk?.BannerAdSize.ANCHORED_ADAPTIVE_BANNER;

  return (
    <View style={style}>
      {BannerAd && bannerUnitId && bannerSize ? (
        <View style={styles.bannerWrap} testID={`ad-banner-${placement}`}>
          <BannerAd
            unitId={bannerUnitId}
            size={bannerSize}
            requestOptions={{ requestNonPersonalizedAdsOnly: true }}
            onAdFailedToLoad={() => setBannerFailed(true)}
          />
        </View>
      ) : null}
    <Pressable
      style={({ pressed }) => [styles.container, pressed && styles.containerPressed]}
      testID={`ad-slot-${placement}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="OmniSaver Pro. Ad-free downloads, faster queue and private captures. View plans"
    >
      <LinearGradient
        colors={COLORS.gradientPro}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        <View style={styles.iconWrap}>
          <MaterialCommunityIcons name="crown-outline" size={22} color={COLORS.gold} />
        </View>

        <View style={styles.copyCol}>
          <Text style={styles.titleText} numberOfLines={1}>
            OmniSaver <Text style={styles.titleAccent}>Pro</Text>
          </Text>
          <Text style={styles.subText} numberOfLines={2}>
            Ad-free, faster queue & private captures
          </Text>
        </View>

        <View style={styles.ctaPill}>
          <Text style={styles.ctaText}>Upgrade</Text>
          <Ionicons name="chevron-forward" size={14} color={COLORS.gold} />
        </View>
      </LinearGradient>
    </Pressable>
    </View>
  );
};

const createStyles = () => StyleSheet.create({
  bannerWrap: {
    alignItems: 'center',
    marginTop: SPACING.sm,
    overflow: 'hidden',
  },
  container: {
    marginVertical: SPACING.sm,
    marginHorizontal: SPACING.xl,
    borderRadius: RADIUS.xl,
  },
  containerPressed: {
    opacity: 0.88,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    minHeight: 72,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.goldSoft,
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
  copyCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  titleText: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '800',
    letterSpacing: -0.2,
    color: COLORS.textPrimary,
  },
  titleAccent: {
    color: COLORS.gold,
  },
  subText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 36,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.goldSoft,
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
  ctaText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.gold,
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});
