import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  Platform,
  AccessibilityInfo,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { FontAwesome5 } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppLogo } from './AppLogo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, registerThemeStyles } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';
import { CURRENT_APP_VERSION } from '../config/updateConfig';

interface OpeningSplashScreenProps {
  onAnimationFinish: () => void;
}

export const OpeningSplashScreen: React.FC<OpeningSplashScreenProps> = ({
  onAnimationFinish,
}) => {
  const [animations] = useState(() => ({
    logoScale: new Animated.Value(0.72),
    logoOpacity: new Animated.Value(0),
    logoRotate: new Animated.Value(0),
    glowScale: new Animated.Value(0.6),
    ringRotate: new Animated.Value(0),
    ringOpacity: new Animated.Value(0),
    glowOpacity: new Animated.Value(0),
    textOpacity: new Animated.Value(0),
    textTranslateY: new Animated.Value(14),
    chipsOpacity: new Animated.Value(0),
    chipsTranslateY: new Animated.Value(12),
    loaderWidth: new Animated.Value(0),
    screenOpacity: new Animated.Value(1),
    screenScale: new Animated.Value(1),
  }));
  const {
    logoScale,
    logoOpacity,
    logoRotate,
    glowScale,
    glowOpacity,
    ringRotate,
    ringOpacity,
    textOpacity,
    textTranslateY,
    chipsOpacity,
    chipsTranslateY,
    loaderWidth,
    screenOpacity,
    screenScale,
  } = animations;
  const insets = useSafeAreaInsets();
  const { isLight } = useTheme();
  const finishRef = useRef(onAnimationFinish);
  useEffect(() => {
    finishRef.current = onAnimationFinish;
  }, [onAnimationFinish]);

  const [statusText, setStatusText] = useState('Preparing your downloads');

  useEffect(() => {
    const useNative = Platform.OS !== 'web';
    let cancelled = false;
    let finished = false;
    const running: Animated.CompositeAnimation[] = [];
    const start = (anim: Animated.CompositeAnimation) => {
      running.push(anim);
      anim.start();
    };
    const finishOnce = () => {
      if (!cancelled && !finished) {
        finished = true;
        finishRef.current();
      }
    };

    // Initial tactile feedback
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }

    // 1. Glowing ambient pulse behind logo
    start(Animated.parallel([
      Animated.timing(glowOpacity, {
        toValue: 0.5,
        duration: 400,
        easing: Easing.out(Easing.quad),
        useNativeDriver: useNative,
      }),
      Animated.spring(glowScale, {
        toValue: 1.15,
        friction: 5,
        tension: 40,
        useNativeDriver: useNative,
      }),
    ]));

    start(Animated.parallel([
      Animated.timing(ringOpacity, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }),
      Animated.timing(ringRotate, {
        toValue: 1,
        duration: 1150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }),
    ]));

    // 2. Logo entrance: smooth spring reveal with subtle rotation
    start(Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        friction: 7,
        tension: 60,
        useNativeDriver: useNative,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }),
      Animated.timing(logoRotate, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.back(1.5)),
        useNativeDriver: useNative,
      }),
    ]));

    // 3. Title & Tagline entrance
    start(Animated.parallel([
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 350,
        delay: 150,
        easing: Easing.out(Easing.quad),
        useNativeDriver: useNative,
      }),
      Animated.timing(textTranslateY, {
        toValue: 0,
        duration: 350,
        delay: 150,
        easing: Easing.out(Easing.quad),
        useNativeDriver: useNative,
      }),
    ]));

    // 4. Platform floating chips entrance
    start(Animated.parallel([
      Animated.timing(chipsOpacity, {
        toValue: 1,
        duration: 380,
        delay: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }),
      Animated.timing(chipsTranslateY, {
        toValue: 0,
        duration: 380,
        delay: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }),
    ]));

    // 5. High-speed progress bar
    start(Animated.timing(loaderWidth, {
      toValue: 1,
      duration: 850,
      delay: 200,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: useNative,
    }));

    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!reduced || cancelled) return;
        running.forEach((a) => a.stop());
        logoScale.setValue(1);
        logoOpacity.setValue(1);
        logoRotate.setValue(1);
        glowOpacity.setValue(0.5);
        ringOpacity.setValue(1);
        textOpacity.setValue(1);
        textTranslateY.setValue(0);
        chipsOpacity.setValue(1);
        chipsTranslateY.setValue(0);
        loaderWidth.setValue(1);
        setStatusText('Ready');
      })
      .catch(() => {});

    const textSwitchTimer = setTimeout(() => {
      setStatusText('Ready');
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }
    }, 600);

    // 6. Cinematic zoom & fade transition to main app
    const exitTimer = setTimeout(() => {
      const exit = Animated.parallel([
        Animated.timing(screenOpacity, {
          toValue: 0,
          duration: 260,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: useNative,
        }),
        Animated.timing(screenScale, {
          toValue: 1.05,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: useNative,
        }),
      ]);
      running.push(exit);
      exit.start(({ finished: done }) => {
        if (done) finishOnce();
      });
      // Safety: never trap the user on the splash.
      setTimeout(finishOnce, 450);
    }, 1150);

    return () => {
      cancelled = true;
      clearTimeout(textSwitchTimer);
      clearTimeout(exitTimer);
      running.forEach((a) => a.stop());
    };
  }, [
    chipsOpacity,
    chipsTranslateY,
    glowOpacity,
    glowScale,
    ringOpacity,
    ringRotate,
    loaderWidth,
    logoOpacity,
    logoRotate,
    logoScale,
    screenOpacity,
    screenScale,
    textOpacity,
    textTranslateY,
  ]);

  const spin = logoRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['-6deg', '0deg'],
  });

  const ringSpin = ringRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '140deg'],
  });



  return (
    <Animated.View
      testID="opening-splash"
      accessibilityLabel="OmniSaver loading"
      style={[
        styles.container,
        {
          opacity: screenOpacity,
          transform: [{ scale: screenScale }],
          paddingTop: Math.max(50, insets.top + 24),
          paddingBottom: Math.max(50, insets.bottom + 24),
        },
      ]}
    >
      <StatusBar style={isLight ? 'dark' : 'light'} />

      {/* Ambient background glow orb */}
      <View style={styles.ambientOrbContainer} pointerEvents="none">
        <Animated.View
          style={[
            styles.ambientGlowOrb,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <LinearGradient
            colors={['rgba(99, 102, 241, 0.38)', 'rgba(139, 92, 246, 0.14)', 'rgba(34, 211, 238, 0)']}
            style={styles.ambientGlowGradient}
          />
        </Animated.View>
      </View>

      <View style={styles.contentWrap}>
        {/* Animated Center Logo */}
        <View style={styles.logoOuter}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.logoRing,
              { opacity: ringOpacity, transform: [{ rotate: ringSpin }] },
            ]}
          />
          <Animated.View
            style={[
              styles.logoWrapper,
              {
                opacity: logoOpacity,
                transform: [{ scale: logoScale }, { rotate: spin }],
              },
            ]}
          >
            <AppLogo size={84} />
          </Animated.View>
        </View>

        {/* Title & Tagline */}
        <Animated.View
          style={[
            styles.textWrapper,
            {
              opacity: textOpacity,
              transform: [{ translateY: textTranslateY }],
            },
          ]}
        >
          <View style={styles.titleRow}>
            <Text style={styles.titlePrefix}>Omni</Text>
            <Text style={styles.titleAccent}>Saver</Text>
          </View>
          <Text style={styles.tagline}>Save videos & audio in high quality</Text>
        </Animated.View>

        {/* Animated Platform Highlights */}
        <Animated.View
          style={[
            styles.platformsRow,
            {
              opacity: chipsOpacity,
              transform: [{ translateY: chipsTranslateY }],
            },
          ]}
        >
          <View style={[styles.platformPill, { borderColor: 'rgba(255, 0, 0, 0.35)' }]}>
            <FontAwesome5 name="youtube" size={11} color="#FF0000" />
            <Text style={styles.platformPillText}>4K/MP3</Text>
          </View>

          <View style={[styles.platformPill, { borderColor: COLORS.accentBorder }]}>
            <FontAwesome5 name="tiktok" size={10} color={COLORS.tiktok} />
            <Text style={styles.platformPillText}>TikTok</Text>
          </View>

          <View style={[styles.platformPill, { borderColor: 'rgba(225, 48, 108, 0.35)' }]}>
            <FontAwesome5 name="instagram" size={10} color="#E1306C" />
            <Text style={styles.platformPillText}>Reels</Text>
          </View>

          <View style={[styles.platformPill, { borderColor: 'rgba(230, 0, 35, 0.35)' }]}>
            <FontAwesome5 name="pinterest" size={10} color="#E60023" />
            <Text style={styles.platformPillText}>Pinterest</Text>
          </View>
        </Animated.View>
      </View>

      {/* Bottom Loading Bar & Status */}
      <Animated.View style={[styles.footer, { opacity: textOpacity }]}>
        <View style={styles.loaderContainer}>
          <View style={styles.loaderTrack}>
            <Animated.View style={[styles.loaderBar, { transform: [{ scaleX: loaderWidth }] }]}>
              <LinearGradient
                colors={COLORS.gradientPrimary}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </View>
          <View style={styles.statusRow}>
            <View style={styles.livePulseDot} />
            <Text style={styles.statusText}>{statusText}</Text>
          </View>
        </View>

        <Text style={styles.versionText}>v{CURRENT_APP_VERSION}</Text>
      </Animated.View>
    </Animated.View>
  );
};

const createStyles = () => StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.bg,
    zIndex: 9999,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 50,
  },
  ambientOrbContainer: {
    position: 'absolute',
    top: '28%',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ambientGlowOrb: {
    width: 240,
    height: 240,
    borderRadius: 120,
    overflow: 'hidden',
  },
  ambientGlowGradient: {
    width: '100%',
    height: '100%',
  },
  contentWrap: {
    flex: 1,
    width: '100%',
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  logoOuter: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 132,
    height: 132,
    marginBottom: 20,
  },
  logoRing: {
    position: 'absolute',
    width: 124,
    height: 124,
    borderRadius: 62,
    borderWidth: 1.5,
    borderColor: 'rgba(34, 211, 238, 0.35)',
    borderTopColor: COLORS.accentPrimary,
    borderRightColor: 'rgba(139, 92, 246, 0.65)',
  },
  logoWrapper: {
    shadowColor: COLORS.accentPrimary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 8,
  },
  textWrapper: {
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  titlePrefix: {
    fontSize: 28,
    fontWeight: '900',
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
  },
  titleAccent: {
    fontSize: 28,
    fontWeight: '900',
    color: COLORS.accentPrimary,
    letterSpacing: -0.6,
  },
  proPill: {
    backgroundColor: 'rgba(34, 211, 238, 0.16)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.4)',
    marginLeft: 6,
  },
  proPillText: {
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.accentPrimary,
    letterSpacing: 0.8,
  },
  tagline: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 6,
    letterSpacing: 0.3,
  },
  platformsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 340,
    gap: 8,
    marginTop: 24,
  },
  platformPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.cardBg,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
  },
  platformPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: 0.2,
  },
  footer: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 40,
    zIndex: 2,
  },
  loaderContainer: {
    width: '100%',
    maxWidth: 240,
    marginBottom: 16,
    alignItems: 'center',
  },
  loaderTrack: {
    width: '100%',
    height: 3,
    backgroundColor: COLORS.cardBgLight,
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 8,
  },
  loaderBar: {
    width: '100%',
    height: '100%',
    borderRadius: 2,
    transformOrigin: 'left',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  livePulseDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.success,
  },
  statusText: {
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 1,
  },
  versionText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 1.2,
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});
