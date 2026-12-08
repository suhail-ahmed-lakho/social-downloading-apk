import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  ScrollView,
  TextInput,
  Linking,
  Platform,
  StatusBar,
  Switch,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { COLORS, registerThemeStyles } from '../theme/colors';
import {
  useProStore,
  syncLicenseWithBackend,
  calculateRemainingTime,
  getPlanDisplayMeta,
  getLiveSupportWhatsapp,
} from '../store/useProStore';
import { showAppAlert } from './AppAlert';
import { useTheme } from '../theme/ThemeContext';

interface UserProfileModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenUpgradeModal: () => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  visible,
  onClose,
  onOpenUpgradeModal,
}) => {
  const pro = useProStore();
  const { mode, isLight, setMode } = useTheme();
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(pro.userName);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    if (visible) {
      void syncLicenseWithBackend();
    }
  }, [visible]);

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      await Haptics.selectionAsync();
      const res = await pro.syncLicense();
      if (res.updated) {
        showAppAlert('Synced!', 'Your VIP subscription status & remaining time have been updated.');
      } else {
        showAppAlert('Up to Date', 'Your account is already synced with the server.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const remaining = calculateRemainingTime(pro.expiryTimestamp);
  const planMeta = getPlanDisplayMeta(pro.planType, pro.isPro, pro.expiryTimestamp);

  const handleCopy = async (text: string, fieldName: string) => {
    try {
      await Haptics.selectionAsync();
      await Clipboard.setStringAsync(text);
      setCopiedField(fieldName);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {}
  };

  const handleSaveName = async () => {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      showAppAlert('Empty Name', 'Please enter a valid display name or reset to your default Guest ID.');
      return;
    }
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await pro.setUserName(trimmed);
      setIsEditingName(false);
      showAppAlert('Profile Updated', `Your display name has been updated to "${trimmed}". Admin can now identify your account easily.`);
    } catch (err: any) {
      showAppAlert('Error', err?.message || 'Could not save profile name.');
    }
  };

  const handleResetToGuest = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await pro.resetToGuestName();
      setNameInput(pro.guestId);
      setIsEditingName(false);
      showAppAlert('Name Reset', `Display name reset to default "${pro.guestId}".`);
    } catch (err: any) {
      showAppAlert('Error', err?.message || 'Could not reset name.');
    }
  };

  const handleOpenWhatsAppSupport = async () => {
    const phone = getLiveSupportWhatsapp();
    const cleanPhone = phone.replace(/[^0-9]/g, '');

    const text =
      `Hello OmniSaver Support Team,\n\n` +
      `• User Name: ${pro.userName}\n` +
      `• Guest ID: ${pro.guestId}\n` +
      `• Hardware ID: ${pro.deviceId}\n` +
      `• Current Plan: ${planMeta.title} (${pro.isPro ? remaining.shortLabel : 'Free'})\n` +
      (pro.expiryTimestamp ? `• Expiry Date: ${remaining.expiryDateFormatted}\n` : '') +
      `\nI need assistance with my account. Thanks!`;

    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;

    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
      } else {
        await handleCopy(url, 'supportText');
        showAppAlert(
          'WhatsApp Notice',
          'WhatsApp is not installed. Details copied to clipboard so you can reach us!'
        );
      }
    } catch (err: any) {
      showAppAlert('Error', err?.message || 'Could not open WhatsApp.');
    }
  };

  const handleDeactivate = () => {
    showAppAlert(
      'Log Out License',
      'Are you sure you want to deactivate your PRO license on this device?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate',
          style: 'destructive',
          onPress: async () => {
            await pro.deactivate();
            onClose();
          },
        },
      ]
    );
  };

  // Avatar initial
  const avatarChar = (pro.userName.charAt(0) || 'G').toUpperCase();

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={styles.safeArea}>
        {/* Top Navigation Bar */}
        <View style={styles.topBar}>
          <Pressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={COLORS.textPrimary} />
          </Pressable>
          <View style={styles.topTitleCol}>
            <View style={styles.badgeRow}>
              <Text style={styles.topTitle}>My VIP Account</Text>
              <View style={[styles.planBadgeMini, { backgroundColor: planMeta.badgeColor }]}>
                <Text style={styles.planBadgeMiniText}>{planMeta.badge}</Text>
              </View>
            </View>
            <Text style={styles.topSubtitle}>Identity & Subscription Status</Text>
          </View>
          <Pressable
            onPress={() => void handleManualSync()}
            style={styles.closeBtn}
            disabled={isSyncing}
          >
            <Ionicons
              name={isSyncing ? 'sync' : 'refresh-outline'}
              size={20}
              color={COLORS.accentPrimary}
            />
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* USER IDENTITY HERO CARD */}
          <View style={styles.userCard}>
            <View style={styles.userHeaderRow}>
              {/* Avatar */}
              <LinearGradient
                colors={pro.isPro ? ['#F3DFA8', '#C9A24B', '#9A7B2D'] : ['#3B82F6', '#1D4ED8']}
                style={styles.avatarWrap}
              >
                {pro.isPro ? (
                  <MaterialCommunityIcons name="crown" size={24} color="#1C1005" />
                ) : (
                  <Text style={styles.avatarText}>{avatarChar}</Text>
                )}
              </LinearGradient>

              {/* User Info Col */}
              <View style={styles.userTextCol}>
                <View style={styles.nameRow}>
                  <Text style={styles.userNameText} numberOfLines={1}>
                    {pro.userName}
                  </Text>
                  {!isEditingName && (
                    <Pressable
                      style={styles.editPencilBtn}
                      onPress={() => {
                        setNameInput(pro.userName);
                        setIsEditingName(true);
                      }}
                    >
                      <Feather name="edit-2" size={13} color={COLORS.accentPrimary} />
                    </Pressable>
                  )}
                </View>
                <Text style={styles.userSubtext}>
                  {pro.isCustomName ? 'Verified Custom Profile Name' : 'Default Guest Profile'}
                </Text>
              </View>
            </View>

            {/* Inline Name Editor */}
            {isEditingName && (
              <View style={styles.editorBox}>
                <Text style={styles.editorLabel}>Edit Profile Name:</Text>
                <TextInput
                  style={styles.nameInput}
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder="e.g. Suhail Lakho"
                  placeholderTextColor={COLORS.textMuted}
                  autoFocus
                  maxLength={32}
                  autoCapitalize="words"
                />
                <Text style={styles.editorHint}>
                  Admin will see this name on the dashboard to verify your payment receipts.
                </Text>
                <View style={styles.editorBtnRow}>
                  <Pressable
                    style={styles.saveNameBtn}
                    onPress={() => void handleSaveName()}
                  >
                    <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                    <Text style={styles.saveNameBtnText}>Save Name</Text>
                  </Pressable>

                  <Pressable
                    style={styles.cancelNameBtn}
                    onPress={() => setIsEditingName(false)}
                  >
                    <Text style={styles.cancelNameBtnText}>Cancel</Text>
                  </Pressable>

                  {pro.isCustomName && (
                    <Pressable
                      style={styles.resetNameBtn}
                      onPress={() => void handleResetToGuest()}
                    >
                      <Text style={styles.resetNameBtnText}>Reset to Guest</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            )}

            {/* Dual ID Cards */}
            <View style={styles.idCardsRow}>
              {/* Guest ID Box */}
              <View style={styles.idBox}>
                <Text style={styles.idBoxLabel}>GUEST ID</Text>
                <View style={styles.idBoxInner}>
                  <Text style={styles.idBoxValue}>{pro.guestId}</Text>
                  <Pressable
                    onPress={() => void handleCopy(pro.guestId, 'guestId')}
                    style={styles.copySmallBtn}
                  >
                    <Ionicons
                      name={copiedField === 'guestId' ? 'checkmark' : 'copy-outline'}
                      size={13}
                      color={copiedField === 'guestId' ? COLORS.success : COLORS.textMuted}
                    />
                  </Pressable>
                </View>
              </View>

              {/* Hardware Device ID Box */}
              <View style={styles.idBox}>
                <Text style={styles.idBoxLabel}>HARDWARE DEVICE ID</Text>
                <View style={styles.idBoxInner}>
                  <Text style={styles.idBoxValue} numberOfLines={1}>
                    {pro.deviceId}
                  </Text>
                  <Pressable
                    onPress={() => void handleCopy(pro.deviceId, 'deviceId')}
                    style={styles.copySmallBtn}
                  >
                    <Ionicons
                      name={copiedField === 'deviceId' ? 'checkmark' : 'copy-outline'}
                      size={13}
                      color={copiedField === 'deviceId' ? COLORS.success : COLORS.textMuted}
                    />
                  </Pressable>
                </View>
              </View>
            </View>
          </View>

          {/* SUBSCRIPTION DETAILS & TIME LEFT CARD */}
          <Text style={styles.sectionTitle}>SUBSCRIPTION PACKAGE & TIME LEFT</Text>

          <View style={[styles.subCard, pro.isPro && styles.subCardPro]}>
            {/* Header in Sub Card */}
            <View style={styles.subCardHeader}>
              <View style={styles.subCardHeaderLeft}>
                <View
                  style={[
                    styles.subIconWrap,
                    { backgroundColor: pro.isPro ? COLORS.goldSoft : COLORS.cardBgLight },
                  ]}
                >
                  <MaterialCommunityIcons
                    name={pro.isPro ? 'crown' : 'shield-outline'}
                    size={20}
                    color={pro.isPro ? COLORS.gold : COLORS.textMuted}
                  />
                </View>
                <View>
                  <Text style={styles.subPlanTitle}>{planMeta.title}</Text>
                  <Text style={styles.subPlanDesc}>{planMeta.description}</Text>
                </View>
              </View>

              <View
                style={[
                  styles.statusBadgePill,
                  {
                    backgroundColor: pro.isPro
                      ? remaining.isGrace
                        ? COLORS.warningSoft
                        : COLORS.successSoft
                      : COLORS.cardBgLight,
                  },
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: pro.isPro
                        ? remaining.isGrace
                          ? COLORS.warning
                          : COLORS.success
                        : COLORS.textMuted,
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.statusBadgeText,
                    {
                      color: pro.isPro
                        ? remaining.isGrace
                          ? COLORS.warning
                          : COLORS.success
                        : COLORS.textSecondary,
                    },
                  ]}
                >
                  {pro.isPro ? (remaining.isGrace ? '24h Grace' : 'Active') : 'Free Tier'}
                </Text>
              </View>
            </View>

            {/* COUNTDOWN HIGHLIGHT BOX */}
            <View
              style={[
                styles.countdownHighlightBox,
                pro.isPro && remaining.isGrace
                  ? styles.countdownGraceBox
                  : pro.isPro
                  ? styles.countdownProBox
                  : styles.countdownFreeBox,
              ]}
            >
              <View style={styles.countdownRow}>
                <Ionicons
                  name={pro.isPro ? 'timer-outline' : 'information-circle-outline'}
                  size={20}
                  color={
                    pro.isPro
                      ? remaining.isGrace
                        ? COLORS.warning
                        : COLORS.success
                      : COLORS.textMuted
                  }
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.countdownTitle}>
                    {pro.isPro ? 'Time Remaining on Subscription:' : 'Subscription Validity:'}
                  </Text>
                  <Text
                    style={[
                      styles.countdownLargeText,
                      {
                        color: pro.isPro
                          ? remaining.isGrace
                            ? COLORS.warning
                            : COLORS.success
                          : COLORS.textPrimary,
                      },
                    ]}
                  >
                    {pro.isPro ? remaining.formatted : 'Unlimited Free Standard Downloads'}
                  </Text>
                </View>
              </View>

              {pro.isPro && pro.expiryTimestamp ? (
                <View style={styles.expiryDateRow}>
                  <Text style={styles.expiryDateLabel}>Expiry Date:</Text>
                  <Text style={styles.expiryDateValue}>{remaining.expiryDateFormatted}</Text>
                </View>
              ) : null}
            </View>

            {/* 24h Grace Notice if applicable */}
            {pro.isPro && remaining.isGrace && (
              <View style={styles.graceAlertBox}>
                <Ionicons name="shield-checkmark-outline" size={16} color={COLORS.warning} />
                <Text style={styles.graceAlertText}>
                  Your TID has been submitted! You have full PRO access during this 24-hour grace window while our admin verifies your receipt.
                </Text>
              </View>
            )}

            {/* Feature Perks List */}
            <View style={styles.perksList}>
              <View style={styles.perkRow}>
                <Ionicons name="checkmark-circle" size={14} color={COLORS.success} />
                <Text style={styles.perkText}>
                  {pro.isPro ? '100% Ad-Free Experience (No banners or popups)' : 'Ad-supported download stream'}
                </Text>
              </View>
              <View style={styles.perkRow}>
                <Ionicons name="checkmark-circle" size={14} color={COLORS.success} />
                <Text style={styles.perkText}>
                  {pro.isPro ? 'Unlimited Private Instagram In-App Browser Captures' : '2 Private IG captures per day'}
                </Text>
              </View>
              <View style={styles.perkRow}>
                <Ionicons name="checkmark-circle" size={14} color={COLORS.success} />
                <Text style={styles.perkText}>
                  {pro.isPro ? '4K / 2K Ultra HD & 320kbps Studio MP3 Audio' : 'Standard 1080p/720p extraction'}
                </Text>
              </View>
              <View style={styles.perkRow}>
                <Ionicons name="checkmark-circle" size={14} color={COLORS.success} />
                <Text style={styles.perkText}>
                  {pro.isPro ? 'Turbo Multi-Core Download Accelerator' : 'Standard download speed'}
                </Text>
              </View>
            </View>

            {/* Action Buttons */}
            <View style={styles.subActionRow}>
              {pro.isPro ? (
                <>
                  <Pressable
                    style={styles.extendPlanBtn}
                    onPress={() => {
                      onClose();
                      onOpenUpgradeModal();
                    }}
                  >
                    <LinearGradient
                      colors={COLORS.gradientPrimary}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.extendPlanGradient}
                    >
                      <MaterialCommunityIcons name="crown" size={15} color="#FFFBEB" />
                      <Text style={styles.extendPlanBtnText}>Extend / Renew Plan</Text>
                    </LinearGradient>
                  </Pressable>

                  <Pressable
                    style={styles.deactivateBtn}
                    onPress={handleDeactivate}
                  >
                    <Text style={styles.deactivateBtnText}>Log Out Key</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable
                  style={styles.upgradeBtnFull}
                  onPress={() => {
                    onClose();
                    onOpenUpgradeModal();
                  }}
                >
                  <LinearGradient
                    colors={[COLORS.gold, COLORS.gold]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.upgradeBtnGradient}
                  >
                    <MaterialCommunityIcons name="crown" size={16} color={COLORS.onGold} />
                    <Text style={styles.upgradeBtnText}>Upgrade to Pro (Rs. 150/mo)</Text>
                  </LinearGradient>
                </Pressable>
              )}
            </View>
          </View>

          {/* APPEARANCE / THEME */}
          <Text style={styles.sectionTitle}>APPEARANCE</Text>
          <View style={styles.themeCard}>
            <View style={styles.themeIconWrap}>
              <Ionicons
                name={isLight ? 'sunny' : 'moon'}
                size={22}
                color={COLORS.accentPrimary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.themeTitle}>{isLight ? 'Light Theme' : 'Dark Theme'}</Text>
              <Text style={styles.themeSub}>
                {isLight
                  ? 'Bright pearl look, easy in daylight'
                  : 'Premium midnight look, easy on the eyes'}
              </Text>
            </View>
            <Switch
              value={isLight}
              onValueChange={(value) => {
                void Haptics.selectionAsync();
                setMode(value ? 'light' : 'dark');
              }}
              trackColor={{ false: COLORS.cardBorderLight, true: COLORS.accentPrimary }}
              thumbColor="#FFFFFF"
              accessibilityLabel="Toggle light theme"
            />
          </View>
          <View style={styles.themeSegment}>
            <Pressable
              style={[styles.themeSegmentBtn, mode === 'dark' && styles.themeSegmentBtnActive]}
              onPress={() => setMode('dark')}
            >
              <Ionicons
                name="moon-outline"
                size={16}
                color={mode === 'dark' ? '#FFFFFF' : COLORS.textSecondary}
              />
              <Text
                style={[
                  styles.themeSegmentText,
                  mode === 'dark' && styles.themeSegmentTextActive,
                ]}
              >
                Dark
              </Text>
            </Pressable>
            <Pressable
              style={[styles.themeSegmentBtn, mode === 'light' && styles.themeSegmentBtnActive]}
              onPress={() => setMode('light')}
            >
              <Ionicons
                name="sunny-outline"
                size={16}
                color={mode === 'light' ? '#FFFFFF' : COLORS.textSecondary}
              />
              <Text
                style={[
                  styles.themeSegmentText,
                  mode === 'light' && styles.themeSegmentTextActive,
                ]}
              >
                Light
              </Text>
            </Pressable>
          </View>

          {/* DEDICATED WHATSAPP SUPPORT BUTTON */}
          <Text style={styles.sectionTitle}>DIRECT PRIORITY SUPPORT</Text>
          <Pressable
            style={styles.whatsappCard}
            onPress={() => void handleOpenWhatsAppSupport()}
          >
            <View style={styles.whatsappIconWrap}>
              <Ionicons name="logo-whatsapp" size={24} color={COLORS.success} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.whatsappTitle}>WhatsApp VIP Desk</Text>
              <Text style={styles.whatsappSub}>
                Pre-fills your Name, Guest ID, and Plan for instant resolution
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </Pressable>

          <View style={{ height: 40 }} />
        </ScrollView>
      </View>
    </Modal>
  );
};

const createStyles = () => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingTop: Platform.OS === 'android' ? ((StatusBar.currentHeight || 24) + 8) : 48,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 18,
    backgroundColor: COLORS.cardBgLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitleCol: {
    alignItems: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  planBadgeMini: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  planBadgeMiniText: {
    fontSize: 10,
    fontWeight: '800',
    // Badge fill (planMeta.badgeColor) is bright in both themes.
    color: '#171717',
    letterSpacing: 0.4,
  },
  topSubtitle: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    padding: 16,
    paddingBottom: Platform.OS === 'ios' ? 76 : 64,
  },
  userCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    marginBottom: 20,
  },
  userHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  userTextCol: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  userNameText: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  editPencilBtn: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: 'rgba(232, 200, 122, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userSubtext: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  editorBox: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.cardBorder,
  },
  editorLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  nameInput: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.4)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  editorHint: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 5,
    marginBottom: 10,
  },
  editorBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  saveNameBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.success,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  saveNameBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cancelNameBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.cardBgLight,
  },
  cancelNameBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  resetNameBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginLeft: 'auto',
  },
  resetNameBtnText: {
    fontSize: 11,
    color: COLORS.danger,
  },
  idCardsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  idBox: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  idBoxLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
  },
  idBoxInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  idBoxValue: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  copySmallBtn: {
    padding: 3,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.8,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  subCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    marginBottom: 20,
  },
  subCardPro: {
    borderColor: 'rgba(251, 191, 36, 0.35)',
  },
  subCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subCardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  subIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subPlanTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  subPlanDesc: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  statusBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  countdownHighlightBox: {
    marginTop: 14,
    borderRadius: 12,
    padding: 14,
  },
  countdownProBox: {
    backgroundColor: 'rgba(52, 211, 153, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.3)',
  },
  countdownGraceBox: {
    backgroundColor: 'rgba(251, 191, 36, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
  },
  countdownFreeBox: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  countdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  countdownTitle: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  countdownLargeText: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  expiryDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.cardBorder,
  },
  expiryDateLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  expiryDateValue: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  graceAlertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    padding: 10,
    borderRadius: 8,
    marginTop: 10,
  },
  graceAlertText: {
    fontSize: 11,
    color: COLORS.warning,
    flex: 1,
    lineHeight: 15,
  },
  perksList: {
    marginTop: 14,
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.cardBorder,
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  perkText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  subActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  extendPlanBtn: {
    flex: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  extendPlanGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
  },
  extendPlanBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFBEB',
  },
  deactivateBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: 'rgba(251, 113, 133, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 113, 133, 0.25)',
  },
  deactivateBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.danger,
  },
  upgradeBtnFull: {
    flex: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  upgradeBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  upgradeBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.onGold,
  },
  whatsappCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(37, 211, 102, 0.25)',
  },
  whatsappIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(37, 211, 102, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  whatsappTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  whatsappSub: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  themeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: 20,
    padding: 18,
    marginBottom: 10,
  },
  themeIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
  },
  themeTitle: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary },
  themeSub: { fontSize: 12, fontWeight: '500', color: COLORS.textMuted, marginTop: 2 },
  themeSegment: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.cardBgLight,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: 999,
    padding: 7,
    marginBottom: 20,
  },
  themeSegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 999,
  },
  themeSegmentBtnActive: { backgroundColor: COLORS.accentDark },
  themeSegmentText: { fontSize: 13.5, fontWeight: '800', color: COLORS.textSecondary },
  themeSegmentTextActive: { color: '#FFFFFF' },

});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});
