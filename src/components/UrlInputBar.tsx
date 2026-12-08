import React, { useMemo, useState } from 'react';
import {
  View,
  TextInput,
  StyleSheet,
  Pressable,
  Text,
} from 'react-native';
import { Ionicons, Feather, FontAwesome5 } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { COLORS, RADIUS, SPACING, TOUCH_TARGET, registerThemeStyles } from '../theme/colors';
import { PrimaryButton } from './ui';
import { PlatformType } from '../types';
import { detectPlatform, cleanInputUrl } from '../services/api/extractor';

interface UrlInputBarProps {
  url: string;
  onChangeUrl: (text: string) => void;
  onSubmit: () => void;
  isLoading: boolean;
}

export const UrlInputBar: React.FC<UrlInputBarProps> = ({
  url,
  onChangeUrl,
  onSubmit,
  isLoading,
}) => {
  const detected = useMemo<PlatformType>(() => detectPlatform(url), [url]);
  const [isFocused, setIsFocused] = useState(false);

  const handlePaste = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const text = await Clipboard.getStringAsync();
      if (text) {
        const cleaned = cleanInputUrl(text);
        onChangeUrl(cleaned);
      }
    } catch (e) {
      console.warn('Paste failed', e);
    }
  };

  const handleClear = () => {
    onChangeUrl('');
  };

  const getPlatformIcon = () => {
    if (url.includes('music.youtube.com')) {
      return (
        <View style={[styles.platformIconFrame, { backgroundColor: 'rgba(255, 0, 0, 0.12)' }]}>
          <Ionicons name="musical-notes" size={14} color="#FF0000" />
        </View>
      );
    }
    switch (detected) {
      case 'tiktok':
        return (
          <View style={[styles.platformIconFrame, { backgroundColor: 'rgba(0, 242, 254, 0.12)' }]}>
            <FontAwesome5 name="tiktok" size={13} color={COLORS.tiktok} />
          </View>
        );
      case 'instagram':
        return (
          <View style={[styles.platformIconFrame, { backgroundColor: 'rgba(225, 48, 108, 0.12)' }]}>
            <FontAwesome5 name="instagram" size={13} color="#E1306C" />
          </View>
        );
      case 'youtube':
      case 'youtube_music':
        return (
          <View style={[styles.platformIconFrame, { backgroundColor: 'rgba(255, 0, 0, 0.12)' }]}>
            <FontAwesome5 name="youtube" size={13} color="#FF0000" />
          </View>
        );
      case 'pinterest':
        return (
          <View style={[styles.platformIconFrame, { backgroundColor: 'rgba(230, 0, 35, 0.12)' }]}>
            <FontAwesome5 name="pinterest" size={13} color="#E60023" />
          </View>
        );
      default:
        return (
          <View style={[styles.platformIconFrame, { backgroundColor: COLORS.surface }]}>
            <Feather name="link-2" size={14} color={COLORS.textMuted} />
          </View>
        );
    }
  };

  const hasUrl = !!url.trim();

  return (
    <View style={styles.container}>
      {/* Search / Input Box */}
      <View
        style={[
          styles.inputWrapper,
          isFocused && styles.inputWrapperFocused,
          detected !== 'unknown' && styles.inputWrapperDetected,
        ]}
      >
        <View style={styles.iconContainer}>{getPlatformIcon()}</View>

        <TextInput
          testID="url-input"
          style={styles.input}
          placeholder="Paste video or song link"
          placeholderTextColor={COLORS.textMuted}
          value={url}
          onChangeText={onChangeUrl}
          autoCapitalize="none"
          keyboardType="url"
          autoComplete="off"
          autoCorrect={false}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onSubmitEditing={onSubmit}
          returnKeyType="go"
          accessibilityLabel="Media link"
          accessibilityHint="Paste a YouTube, TikTok, Instagram, or Pinterest link"
        />

        {url.length > 0 ? (
          <Pressable
            testID="url-clear-btn"
            accessibilityRole="button"
            accessibilityLabel="Clear link"
            style={styles.actionBtn}
            onPress={handleClear}
          >
            <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
          </Pressable>
        ) : (
          <Pressable
            testID="url-paste-btn"
            accessibilityRole="button"
            accessibilityLabel="Paste link from clipboard"
            style={styles.pasteBadge}
            onPress={handlePaste}
          >
            <Ionicons name="clipboard-outline" size={12} color={COLORS.accentPrimary} />
            <Text style={styles.pasteText}>Paste</Text>
          </Pressable>
        )}
      </View>

      <PrimaryButton
        testID="get-download-link-btn"
        label={isLoading ? 'Fetching media…' : 'Get Download Link'}
        icon="arrow-down-circle-outline"
        loading={isLoading}
        disabled={!hasUrl}
        accessibilityHint="Fetches download options for the pasted link"
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onSubmit();
        }}
      />
    </View>
  );
};

const createStyles = () => StyleSheet.create({
  container: {
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.lg,
    gap: SPACING.md,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBgLight,
    borderRadius: RADIUS.xl,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xs,
    minHeight: 56,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  inputWrapperFocused: {
    borderColor: COLORS.cardBorderActive,
    backgroundColor: COLORS.cardBgLight,
  },
  inputWrapperDetected: {
    borderColor: COLORS.accentBorder,
  },
  iconContainer: {
    marginRight: 10,
  },
  platformIconFrame: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_TARGET,
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  actionBtn: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.accentSoft,
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    marginRight: SPACING.xs,
    borderRadius: RADIUS.pill,
    gap: 5,
  },
  pasteText: {
    color: COLORS.accentPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});
