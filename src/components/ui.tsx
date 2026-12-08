import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
  Animated,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING, TOUCH_TARGET, TYPE, registerThemeStyles } from '../theme/colors';

interface PressableSurfaceProps {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

/** Shared press feedback so every tappable surface behaves consistently. */
export const PressableSurface: React.FC<PressableSurfaceProps> = ({
  children,
  onPress,
  disabled,
  style,
  accessibilityLabel,
  accessibilityHint,
  testID,
}) => (
  <Pressable
    testID={testID}
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityHint={accessibilityHint}
    accessibilityState={{ disabled: !!disabled }}
    style={({ pressed }) => [
      style,
      pressed && !disabled ? styles.pressed : null,
      disabled ? styles.disabled : null,
    ]}
  >
    {children}
  </Pressable>
);

interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
  active?: boolean;
  testID?: string;
  badge?: boolean;
}

export const IconButton: React.FC<IconButtonProps> = ({
  icon,
  label,
  onPress,
  active,
  testID,
  badge,
}) => (
  <PressableSurface
    testID={testID}
    onPress={onPress}
    accessibilityLabel={label}
    style={[styles.iconButton, active && styles.iconButtonActive]}
  >
    <Ionicons
      name={icon}
      size={19}
      color={active ? COLORS.accentPrimary : COLORS.textSecondary}
    />
    {badge ? <View style={styles.iconBadge} /> : null}
  </PressableSurface>
);

interface PrimaryButtonProps {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  testID?: string;
  accessibilityHint?: string;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = ({
  label,
  onPress,
  disabled,
  loading,
  icon,
  testID,
  accessibilityHint,
}) => {
  const isDisabled = disabled || loading;
  return (
    <PressableSurface
      testID={testID}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      style={styles.primaryButtonShell}
    >
      {isDisabled && !loading ? (
        <View style={[styles.primaryButton, styles.primaryButtonDisabled]}>
          {icon ? <Ionicons name={icon} size={19} color={COLORS.textMuted} /> : null}
          <Text style={styles.primaryButtonDisabledText}>{label}</Text>
        </View>
      ) : (
        <LinearGradient
          colors={COLORS.gradientPrimary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.primaryButton}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : icon ? (
            <Ionicons name={icon} size={19} color="#FFFFFF" />
          ) : null}
          <Text style={styles.primaryButtonText}>{label}</Text>
        </LinearGradient>
      )}
    </PressableSurface>
  );
};

interface EmptyStateProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  actionTestID?: string;
  testID?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  actionTestID,
  testID,
}) => (
  <View style={styles.emptyState} testID={testID}>
    <View style={styles.emptyIconFrame}>
      <Ionicons name={icon} size={30} color={COLORS.accentPrimary} />
    </View>
    <Text style={styles.emptyTitle}>{title}</Text>
    <Text style={styles.emptyMessage}>{message}</Text>
    {actionLabel && onAction ? (
      <View style={styles.emptyAction}>
        <PrimaryButton
          label={actionLabel}
          onPress={onAction}
          testID={actionTestID}
          icon="arrow-forward-circle-outline"
        />
      </View>
    ) : null}
  </View>
);

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({ title, subtitle, right }) => (
  <View style={styles.screenHeader}>
    <View style={styles.screenHeaderText}>
      <Text style={styles.screenTitle} accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text style={styles.screenSubtitle}>{subtitle}</Text> : null}
    </View>
    {right}
  </View>
);

const createStyles = () => StyleSheet.create({
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.985 }],
  },
  disabled: {
    opacity: 0.72,
  },
  iconButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  iconButtonActive: {
    borderColor: COLORS.accentBorder,
    backgroundColor: COLORS.accentSoft,
  },
  iconBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.accentPrimary,
    borderWidth: 1.5,
    borderColor: COLORS.bg,
  },
  primaryButtonShell: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    ...SHADOWS.card,
  },
  primaryButton: {
    minHeight: 52,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  primaryButtonDisabled: {
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  primaryButtonDisabledText: {
    color: COLORS.textMuted,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xxl,
    paddingVertical: SPACING.xxxl,
  },
  emptyIconFrame: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.lg,
  },
  emptyTitle: {
    ...TYPE.sectionTitle,
    fontSize: 18,
    lineHeight: 23,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  emptyMessage: {
    ...TYPE.bodySmall,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: SPACING.sm,
    maxWidth: 320,
  },
  emptyAction: {
    alignSelf: 'stretch',
    marginTop: SPACING.xl,
  },
  screenHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.lg,
  },
  screenHeaderText: {
    flex: 1,
  },
  screenTitle: {
    ...TYPE.title,
    color: COLORS.textPrimary,
  },
  screenSubtitle: {
    ...TYPE.bodySmall,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  skeletonWrap: {
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  skeletonLine: {
    height: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cardBgElevated,
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});


/** Subtle pulsing skeleton lines for loading states (native-driver opacity). */
export const SkeletonLines: React.FC<{ testID?: string }> = ({ testID }) => {
  const [opacity] = useState(() => new Animated.Value(0.45));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 650,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 650,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.View style={[styles.skeletonWrap, { opacity }]} testID={testID}>
      <View style={[styles.skeletonLine, { width: '72%' }]} />
      <View style={[styles.skeletonLine, { width: '48%' }]} />
    </Animated.View>
  );
};

/** Smooth native-driver progress fill (scaleX, no layout animation). */
export const AnimatedProgress: React.FC<{
  percent: number;
  colors: readonly [string, string, ...string[]];
  testID?: string;
}> = ({ percent, colors, testID }) => {
  const clamped = Math.max(0, Math.min(100, percent)) / 100;
  const [value] = useState(() => new Animated.Value(clamped));
  useEffect(() => {
    const anim = Animated.timing(value, {
      toValue: clamped,
      duration: 350,
      useNativeDriver: Platform.OS !== 'web',
    });
    anim.start();
    return () => anim.stop();
  }, [clamped, value]);
  return (
    <Animated.View
      testID={testID}
      style={{
        width: '100%',
        height: '100%',
        borderRadius: RADIUS.pill,
        overflow: 'hidden',
        transformOrigin: 'left',
        transform: [{ scaleX: value }],
      }}
    >
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
    </Animated.View>
  );
};

/** Small spring pop used for download-completed success state. */
export const SuccessPop: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [scale] = useState(() => new Animated.Value(0.6));
  useEffect(() => {
    const anim = Animated.spring(scale, {
      toValue: 1,
      friction: 5,
      tension: 90,
      useNativeDriver: Platform.OS !== 'web',
    });
    anim.start();
    return () => anim.stop();
  }, [scale]);
  return <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>;
};
