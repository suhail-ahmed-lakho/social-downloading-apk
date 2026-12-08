import React, { useCallback, useEffect, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, RADIUS, SPACING, registerThemeStyles } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';

export interface AppAlertButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void | Promise<void>;
}

interface AppAlertRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AppAlertButton[];
}

type Listener = (request: AppAlertRequest) => void;

let listener: Listener | null = null;
let nextId = 1;
const pendingQueue: AppAlertRequest[] = [];

/**
 * Themed replacement for the native gray Alert.alert dialog.
 * Same call shape: showAppAlert(title, message?, buttons?).
 * Requests queue so back-to-back alerts never clobber each other.
 */
export function showAppAlert(
  title: string,
  message?: string,
  buttons?: AppAlertButton[]
): void {
  const request: AppAlertRequest = {
    id: nextId++,
    title,
    message,
    buttons: buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }],
  };
  if (listener) {
    listener(request);
  } else {
    pendingQueue.push(request);
  }
}

function iconForTitle(title: string): { name: keyof typeof Ionicons.glyphMap; tone: string } {
  const t = title.toLowerCase();
  if (/(error|failed|fail|cannot|empty|invalid|limit|denied|unavailable)/.test(t)) {
    return { name: 'alert-circle', tone: COLORS.warning };
  }
  if (/(clear|delete|deactivate|remove|revoke)/.test(t)) {
    return { name: 'trash-outline', tone: COLORS.danger };
  }
  if (/(activated|synced|updated|success|up to date|reset|saved|complete|ready)/.test(t)) {
    return { name: 'checkmark-circle', tone: COLORS.success };
  }
  if (/(update|upgrade|pro|vip)/.test(t)) {
    return { name: 'rocket-outline', tone: COLORS.accentPrimary };
  }
  return { name: 'information-circle', tone: COLORS.accentPrimary };
}

export const AppAlertProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Subscribe to theme changes so an open alert repaints in place too
  // (this provider sits outside AppContent's re-render cascade).
  useTheme();
  const [queue, setQueue] = useState<AppAlertRequest[]>(() =>
    pendingQueue.splice(0, pendingQueue.length)
  );
  const [scale] = useState(() => new Animated.Value(0.92));
  const [opacity] = useState(() => new Animated.Value(0));
  const current = queue[0] ?? null;

  useEffect(() => {
    listener = (request) => setQueue((prev) => [...prev, request]);
    return () => {
      listener = null;
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    scale.setValue(0.92);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 22, bounciness: 6 }),
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }),
    ]).start();
  }, [current, opacity, scale]);

  const dismiss = useCallback((button: AppAlertButton) => {
    setQueue((prev) => prev.slice(1));
    // Run after the modal closes so follow-up modals/navigation are not blocked.
    setTimeout(() => {
      void button.onPress?.();
    }, 60);
  }, []);

  const icon = current ? iconForTitle(current.title) : null;
  const stackButtons =
    !!current &&
    (current.buttons.length > 2 || current.buttons.some((b) => b.text.length > 18));

  return (
    <>
      {children}
      <Modal
        visible={!!current}
        transparent
        animationType="none"
        onRequestClose={() => {
          if (!current) return;
          const cancel = current.buttons.find((b) => b.style === 'cancel');
          dismiss(cancel ?? current.buttons[current.buttons.length - 1]);
        }}
      >
        <Animated.View style={[styles.overlay, { opacity }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityLabel="Dismiss dialog"
            onPress={() => {
              if (!current) return;
              const cancel = current.buttons.find((b) => b.style === 'cancel');
              if (cancel) dismiss(cancel);
            }}
          />
          {current && icon ? (
            <Animated.View style={[styles.card, { transform: [{ scale }] }]} testID="app-alert">
              <View style={[styles.iconCircle, { borderColor: icon.tone }]}>
                <Ionicons name={icon.name} size={26} color={icon.tone} />
              </View>
              <Text style={styles.title}>{current.title}</Text>
              {current.message ? <Text style={styles.message}>{current.message}</Text> : null}
              <View style={[styles.buttons, stackButtons && styles.buttonsStacked]}>
                {current.buttons.map((button, index) => {
                  const isCancel = button.style === 'cancel';
                  const isDestructive = button.style === 'destructive';
                  const isPrimary = !isCancel && !isDestructive;
                  return (
                    <Pressable
                      key={`${button.text}-${index}`}
                      accessibilityRole="button"
                      accessibilityLabel={button.text}
                      onPress={() => dismiss(button)}
                      style={({ pressed }) => [
                        styles.button,
                        stackButtons && styles.buttonStacked,
                        isCancel && styles.buttonCancel,
                        isDestructive && styles.buttonDestructive,
                        pressed && styles.buttonPressed,
                      ]}
                    >
                      {isPrimary ? (
                        <LinearGradient
                          colors={COLORS.gradientPrimary}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.buttonGradient}
                        >
                          <Text style={styles.buttonTextPrimary}>{button.text}</Text>
                        </LinearGradient>
                      ) : (
                        <Text
                          style={[
                            styles.buttonText,
                            isDestructive && styles.buttonTextDestructive,
                          ]}
                        >
                          {button.text}
                        </Text>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </Animated.View>
          ) : null}
        </Animated.View>
      </Modal>
    </>
  );
};

const createStyles = () => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 6, 12, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: COLORS.cardBg,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.cardBorderLight,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.lg,
    alignItems: 'center',
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    backgroundColor: COLORS.cardBgLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: SPACING.sm,
  },
  buttons: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
    width: '100%',
  },
  buttonsStacked: {
    flexDirection: 'column',
  },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  buttonStacked: {
    flex: 0,
    width: '100%',
  },
  buttonCancel: {
    backgroundColor: COLORS.cardBgLight,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  buttonDestructive: {
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: COLORS.danger,
  },
  buttonPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.98 }],
  },
  buttonGradient: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  buttonTextPrimary: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  buttonText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: SPACING.md,
  },
  buttonTextDestructive: {
    color: COLORS.danger,
    fontWeight: '800',
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});
