import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Linking,
  Platform,
  StatusBar,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, FontAwesome5, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { COLORS, registerThemeStyles } from '../theme/colors';
import {
  useProStore,
  PRO_PRICING,
  getLivePaymentChannels,
  buildPaymentProofWhatsAppUrl,
  activateLicenseKey,
} from '../store/useProStore';
import { showAppAlert } from './AppAlert';

interface ProUpgradeModalProps {
  visible: boolean;
  onClose: () => void;
  initialTab?: 'pricing' | 'activate' | 'payment';
}

export const ProUpgradeModal: React.FC<ProUpgradeModalProps> = ({
  visible,
  onClose,
  initialTab = 'pricing',
}) => {
  const pro = useProStore();
  const [activeTab, setActiveTab] = useState<'pricing' | 'activate' | 'payment'>(initialTab);
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'quarterly' | 'yearly'>('monthly');
  const [selectedChannel, setSelectedChannel] = useState<string>('easypaisa');
  const [licenseKeyInput, setLicenseKeyInput] = useState('');
  const [tidInput, setTidInput] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleCopy = async (text: string, fieldName: string) => {
    try {
      await Haptics.selectionAsync();
      await Clipboard.setStringAsync(text);
      setCopiedField(fieldName);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {}
  };

  const handleActivateKey = async () => {
    if (!licenseKeyInput.trim()) {
      showAppAlert('Empty License', 'Please paste or enter your OmniSaver PRO license key.');
      return;
    }

    setIsActivating(true);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const res = await activateLicenseKey(licenseKeyInput.trim(), pro.deviceId);
      if (res.success) {
        showAppAlert('PRO Activated', res.message, [
          {
            text: 'Enjoy PRO',
            onPress: () => {
              setLicenseKeyInput('');
              onClose();
            },
          },
        ]);
      } else {
        showAppAlert('Activation Failed', res.message);
      }
    } catch (err: any) {
      showAppAlert('Error', err?.message || 'Could not verify license key.');
    } finally {
      setIsActivating(false);
    }
  };

  const handleInstantTidActivation = async () => {
    if (!tidInput.trim()) {
      showAppAlert(
        'Transaction ID Required',
        'Please enter your 6-12 digit EasyPaisa, JazzCash, or NayaPay Transaction ID (TID) to activate PRO instantly.'
      );
      return;
    }

    setIsActivating(true);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const res = await activateLicenseKey(tidInput.trim(), pro.deviceId, selectedPlan);
      if (res.success) {
        showAppAlert('PRO Activated', res.message, [
          {
            text: 'Start Using PRO',
            onPress: () => {
              setTidInput('');
              onClose();
            },
          },
        ]);
      } else {
        showAppAlert('Activation Failed', res.message);
      }
    } catch (err: any) {
      showAppAlert('Error', err?.message || 'Could not verify transaction.');
    } finally {
      setIsActivating(false);
    }
  };

  const handleOpenWhatsAppSupport = async () => {
    const liveChannels = getLivePaymentChannels();
    const channelObj = liveChannels.find((c) => c.id === selectedChannel);
    const channelName = channelObj ? channelObj.name : selectedChannel;

    const url = buildPaymentProofWhatsAppUrl({
      planId: selectedPlan,
      tid: tidInput.trim(),
      paymentMethod: channelName,
    });

    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
      } else {
        await handleCopy(url, 'proofLink');
        showAppAlert(
          'WhatsApp Notice',
          'WhatsApp is not installed. Details copied to clipboard so you can message us directly!'
        );
      }
    } catch (err: any) {
      showAppAlert('Error', err?.message || 'Could not open WhatsApp.');
    }
  };

  const renderComparisonRow = (feature: string, freeText: string, proText: string, isAccent = false) => (
    <View style={styles.compRow}>
      <Text style={[styles.compFeature, isAccent && styles.compFeatureAccent]}>{feature}</Text>
      <Text style={styles.compFree}>{freeText}</Text>
      <View style={styles.compProWrap}>
        <Ionicons name="checkmark-circle" size={14} color={COLORS.accentPrimary} />
        <Text style={styles.compPro}>{proText}</Text>
      </View>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={styles.safeArea}>
        {/* Top App Bar */}
        <View style={styles.topBar}>
          <Pressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={COLORS.textPrimary} />
          </Pressable>
          <View style={styles.topTitleCol}>
            <View style={styles.badgeRow}>
              <Text style={styles.topTitle}>OmniSaver</Text>
              <LinearGradient
                colors={COLORS.gradientPrimary}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.proPill}
              >
                <Text style={styles.proPillText}>PRO VIP</Text>
              </LinearGradient>
            </View>
            <Text style={styles.topSubtitle}>No Ads • 4K Streams • Unlimited Capture</Text>
          </View>
          <View style={{ width: 36 }} />
        </View>

        {/* Tab Switcher */}
        <View style={styles.tabBar}>
          <Pressable
            style={[styles.tabBtn, activeTab === 'pricing' && styles.tabBtnActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setActiveTab('pricing');
            }}
          >
            <Ionicons
              name="sparkles"
              size={13}
              color={activeTab === 'pricing' ? COLORS.accentPrimary : COLORS.textMuted}
            />
            <Text style={[styles.tabText, activeTab === 'pricing' && styles.tabTextActive]}>
              Plans & Features
            </Text>
          </Pressable>

          <Pressable
            style={[styles.tabBtn, activeTab === 'activate' && styles.tabBtnActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setActiveTab('activate');
            }}
          >
            <Ionicons
              name="key-outline"
              size={13}
              color={activeTab === 'activate' ? COLORS.accentPrimary : COLORS.textMuted}
            />
            <Text style={[styles.tabText, activeTab === 'activate' && styles.tabTextActive]}>
              Activate License
            </Text>
          </Pressable>

          <Pressable
            style={[styles.tabBtn, activeTab === 'payment' && styles.tabBtnActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setActiveTab('payment');
            }}
          >
            <Ionicons
              name="card-outline"
              size={13}
              color={activeTab === 'payment' ? COLORS.accentPrimary : COLORS.textMuted}
            />
            <Text style={[styles.tabText, activeTab === 'payment' && styles.tabTextActive]}>
              Local Payment
            </Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* TAB 1: PRICING & FEATURE COMPARISON */}
          {activeTab === 'pricing' && (
            <View style={styles.tabContent}>
              {/* Active Plan Status Hero if already PRO */}
              {pro.isPro && (
                <View style={styles.activePlanHeroBox}>
                  <View style={styles.activePlanHeroTop}>
                    <View style={styles.activePlanHeroTitleRow}>
                      <MaterialCommunityIcons name="crown" size={18} color={COLORS.gold} />
                      <Text style={styles.activePlanHeroTitle}>
                        {pro.planMeta.title}
                      </Text>
                    </View>
                    <View style={[styles.activePlanHeroBadge, { backgroundColor: pro.planMeta.badgeColor }]}>
                      <Text style={styles.activePlanHeroBadgeText}>{pro.planMeta.badge}</Text>
                    </View>
                  </View>
                  <Text style={styles.activePlanHeroCountdown}>
                    Time Left: <Text style={{ color: COLORS.gold, fontWeight: '800' }}>{pro.remainingTime.formatted}</Text>
                  </Text>
                  {pro.expiryTimestamp && (
                    <Text style={styles.activePlanHeroExpiry}>
                      Expires: {pro.remainingTime.expiryDateFormatted}
                    </Text>
                  )}
                </View>
              )}

              {/* Feature Comparison Box */}
              <View style={styles.comparisonCard}>
                <View style={styles.compHeader}>
                  <Text style={styles.compHeaderTitle}>Feature</Text>
                  <Text style={styles.compHeaderFree}>Free</Text>
                  <Text style={styles.compHeaderPro}>PRO VIP</Text>
                </View>
                {renderComparisonRow('Advertisements', 'Banners & Interstitials', '100% Ad-Free', true)}
                {renderComparisonRow('4K & 2K Ultra HD', 'Rewarded Ad Wait', 'Instant 1-Tap', true)}
                {renderComparisonRow('320k Lossless MP3', 'Standard Quality', 'Studio Master', true)}
                {renderComparisonRow('Private IG Browser', '2 Captures / Day', 'Unlimited', true)}
                {renderComparisonRow('Download Threads', 'Standard Speed', 'Turbo Multi-Core')}
              </View>

              {/* Pricing Cards (Single Monthly Package) */}
              <Text style={styles.sectionHeader}>OMNISAVER PRO</Text>

              {/* Monthly Plan - Single Package */}
              <Pressable
                style={[
                  styles.planCard,
                  styles.planCardSelected,
                  styles.popularCardHighlight,
                ]}
                onPress={() => {
                  Haptics.selectionAsync();
                  setSelectedPlan('monthly');
                }}
              >
                <View style={styles.popularBadge}>
                  <Text style={styles.popularBadgeText}>MOST POPULAR • 30 DAYS</Text>
                </View>
                <View style={styles.planRadioCol}>
                  <View style={[styles.radioCircle, styles.radioCircleSelected]}>
                    <View style={styles.radioDot} />
                  </View>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.planTitle}>Monthly VIP Pass</Text>
                  <Text style={styles.planSub}>
                    Unlimited 4K Downloads, Multi-Core Speed & No Ads
                  </Text>
                </View>
                <View style={styles.planPriceCol}>
                  <Text style={styles.planPrice}>Rs. 150</Text>
                  <Text style={styles.planPeriod}>/ 30 days</Text>
                </View>
              </Pressable>

              {/* Bottom Next Step Call to Action */}
              <View style={styles.actionSection}>
                <Pressable
                  style={styles.ctaBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setActiveTab('payment');
                  }}
                >
                  <LinearGradient
                    colors={COLORS.gradientPrimary}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.ctaGradient}
                  >
                    <Ionicons name="card-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.ctaText}>
                      Pay via EasyPaisa / Bank ({PRO_PRICING[selectedPlan].price})
                    </Text>
                  </LinearGradient>
                </Pressable>

                <Pressable
                  style={styles.secondaryTextBtn}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setActiveTab('activate');
                  }}
                >
                  <Text style={styles.secondaryText}>Already have a License Key? Enter Key ›</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* TAB 2: INSTANT LICENSE KEY ACTIVATION */}
          {activeTab === 'activate' && (
            <View style={styles.tabContent}>
              {/* User Device Identifier Box */}
              <View style={styles.deviceIdCard}>
                <View style={styles.deviceIdHeader}>
                  <Ionicons name="hardware-chip-outline" size={16} color={COLORS.accentPrimary} />
                  <Text style={styles.deviceIdTitle}>Your Bound Device ID</Text>
                </View>
                <Text style={styles.deviceIdSub}>
                  Each PRO license binds directly to your unique device identifier.
                </Text>
                <View style={styles.deviceCodeRow}>
                  <Text style={styles.deviceCodeText}>{pro.deviceId}</Text>
                  <Pressable
                    style={styles.deviceCopyBtn}
                    onPress={() => handleCopy(pro.deviceId, 'deviceId')}
                  >
                    <Ionicons
                      name={copiedField === 'deviceId' ? 'checkmark' : 'copy-outline'}
                      size={14}
                      color={COLORS.textPrimary}
                    />
                    <Text style={styles.deviceCopyText}>
                      {copiedField === 'deviceId' ? 'Copied' : 'Copy ID'}
                    </Text>
                  </Pressable>
                </View>
              </View>

              {/* License Input */}
              <View style={styles.inputCard}>
                <Text style={styles.inputLabel}>ENTER ACTIVATION LICENSE KEY</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. OMNI-PRO-XXXX-XXXX"
                  placeholderTextColor={COLORS.textMuted}
                  value={licenseKeyInput}
                  onChangeText={setLicenseKeyInput}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />

                {__DEV__ && (
                  <View style={styles.devKeyBox}>
                    <Ionicons name="construct-outline" size={13} color={COLORS.warning} />
                    <Text style={styles.devKeyLabel}>DEV TEST KEY:</Text>
                    <Pressable
                      onPress={() => setLicenseKeyInput('OMNI-TEST-2026')}
                    >
                      <Text style={styles.devKeyValue}>OMNI-TEST-2026 (Tap to Fill)</Text>
                    </Pressable>
                  </View>
                )}

                <Pressable
                  style={[styles.ctaBtn, { marginTop: 16 }]}
                  onPress={handleActivateKey}
                  disabled={isActivating}
                >
                  <LinearGradient
                    colors={COLORS.gradientPrimary}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.ctaGradient}
                  >
                    {isActivating ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="key" size={17} color="#FFFFFF" />
                    )}
                    <Text style={styles.ctaText}>
                      {isActivating ? 'Verifying Key...' : 'Verify & Activate PRO'}
                    </Text>
                  </LinearGradient>
                </Pressable>
              </View>

              {/* Status info */}
              {pro.isPro && (
                <View style={styles.activeStatusBox}>
                  <Ionicons name="shield-checkmark" size={20} color={COLORS.success} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.activeStatusTitle}>PRO VIP Is Currently Active</Text>
                    <Text style={styles.activeStatusSub}>
                      Plan: {pro.planType.toUpperCase()} • Expires:{' '}
                      {pro.expiryTimestamp
                        ? new Date(pro.expiryTimestamp).toLocaleDateString()
                        : 'Never'}
                    </Text>
                  </View>
                  <Pressable
                    style={styles.deactivateBtn}
                    onPress={() => {
                      showAppAlert('Deactivate License', 'Are you sure you want to log out of PRO?', [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Deactivate', style: 'destructive', onPress: () => void pro.deactivate() },
                      ]);
                    }}
                  >
                    <Text style={styles.deactivateText}>Log Out</Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}

          {/* TAB 3: LOCAL PAYMENT & PROOF SUBMISSION */}
          {activeTab === 'payment' && (
            <View style={styles.tabContent}>
              {/* Selected Plan Summary Banner */}
              <View style={styles.selectedPlanBanner}>
                <View style={styles.selectedPlanLeft}>
                  <MaterialCommunityIcons name="crown" size={18} color={COLORS.gold} />
                  <View>
                    <Text style={styles.selectedPlanTitle}>
                      {PRO_PRICING[selectedPlan].title} • {PRO_PRICING[selectedPlan].duration}
                    </Text>
                    <Text style={styles.selectedPlanSubtitle}>Total Payable: {PRO_PRICING[selectedPlan].price}</Text>
                  </View>
                </View>
                <Pressable
                  onPress={() => setActiveTab('pricing')}
                  style={styles.changePlanBtn}
                >
                  <Text style={styles.changePlanBtnText}>Change Plan ›</Text>
                </Pressable>
              </View>

              <Text style={styles.sectionHeader}>1. SELECT LOCAL PAYMENT METHOD</Text>

              {/* Payment Methods */}
              {getLivePaymentChannels().map((ch) => {
                const isSelected = selectedChannel === ch.id;
                return (
                  <Pressable
                    key={ch.id}
                    style={[styles.channelCard, isSelected && styles.channelCardSelected]}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSelectedChannel(ch.id);
                    }}
                  >
                    <View style={styles.channelHeader}>
                      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <FontAwesome5
                          name={ch.id === 'bank' ? 'university' : 'wallet'}
                          size={15}
                          color={COLORS.accentPrimary}
                        />
                        <Text style={styles.channelName}>{ch.name}</Text>
                        <View style={[styles.channelBadge, { backgroundColor: `${ch.color}22` }]}>
                          <Text style={[styles.channelBadgeText, { color: COLORS.textPrimary }]}>{ch.badge}</Text>
                        </View>
                      </View>

                      <View style={[styles.radioCircle, isSelected && styles.radioCircleSelected]}>
                        {isSelected && <View style={styles.radioDot} />}
                      </View>
                    </View>

                    <View style={styles.accountBox}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.accountNumberLabel}>Account / IBAN Number:</Text>
                        <Text style={styles.accountNumberValue} selectable>
                          {ch.accountNumber}
                        </Text>
                        <Text style={styles.accountTitleValue}>Title: {ch.accountTitle}</Text>
                      </View>

                      <Pressable
                        style={styles.copyPill}
                        onPress={() => handleCopy(ch.accountNumber, ch.id)}
                      >
                        <Ionicons
                          name={copiedField === ch.id ? 'checkmark' : 'copy-outline'}
                          size={12}
                          color={COLORS.textPrimary}
                        />
                        <Text style={styles.copyPillText}>
                          {copiedField === ch.id ? 'Copied' : 'Copy'}
                        </Text>
                      </Pressable>
                    </View>
                  </Pressable>
                );
              })}

              <Text style={[styles.sectionHeader, { marginTop: 16 }]}>2. SUBMIT TRANSACTION ID (TID)</Text>

              <View style={styles.inputCard}>
                <Text style={styles.inputLabel}>TRANSACTION ID (FROM RECEIPT)</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. TID-9823487192"
                  placeholderTextColor={COLORS.textMuted}
                  value={tidInput}
                  onChangeText={setTidInput}
                  autoCapitalize="characters"
                />

                <View style={styles.proofSummary}>
                  <Text style={styles.proofSummaryTitle}>Ready to Submit Verification:</Text>
                  <Text style={styles.proofSummaryLine}>
                    • Plan: <Text style={{ color: COLORS.textPrimary, fontWeight: '700' }}>{PRO_PRICING[selectedPlan].title} ({PRO_PRICING[selectedPlan].price} / {PRO_PRICING[selectedPlan].duration})</Text>
                  </Text>
                  <Text style={styles.proofSummaryLine}>
                    • Payment Method: <Text style={{ color: COLORS.textPrimary, fontWeight: '700' }}>{getLivePaymentChannels().find((c) => c.id === selectedChannel)?.name || selectedChannel}</Text>
                  </Text>
                  <Text style={styles.proofSummaryLine}>
                    • Device Hardware ID: <Text style={{ color: COLORS.textPrimary, fontWeight: '700' }}>{pro.deviceId}</Text>
                  </Text>
                </View>

                <Pressable
                  style={[styles.ctaBtn, { marginTop: 16 }]}
                  onPress={handleInstantTidActivation}
                >
                  <LinearGradient
                    colors={COLORS.gradientPrimary}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.ctaGradient}
                  >
                    {isActivating ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="flash" size={18} color="#FFFFFF" />
                    )}
                    <Text style={styles.ctaText}>
                      {isActivating ? 'Verifying Transaction...' : 'Verify & Activate PRO Instantly'}
                    </Text>
                  </LinearGradient>
                </Pressable>

                <Pressable
                  style={{ marginTop: 14, alignItems: 'center' }}
                  onPress={handleOpenWhatsAppSupport}
                >
                  <Text style={{ color: COLORS.success, fontSize: 13, fontWeight: '600' }}>
                    Need help with payment? Chat with WhatsApp Support ›
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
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
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
    backgroundColor: COLORS.cardBg,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.cardBgLight,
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
  },
  proPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  proPillText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  topSubtitle: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
    gap: 8,
  },
  tabBtn: {
    minHeight: 44,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    gap: 5,
  },
  tabBtnActive: {
    backgroundColor: 'rgba(34, 211, 238, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.35)',
  },
  tabText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  tabTextActive: {
    color: COLORS.accentPrimary,
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 76 : 64,
  },
  selectedPlanBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(251, 191, 36, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
    borderRadius: 14,
    padding: 12,
  },
  selectedPlanLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  selectedPlanTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  selectedPlanSubtitle: {
    fontSize: 11,
    color: COLORS.gold,
    marginTop: 1,
    fontWeight: '600',
  },
  changePlanBtn: {
    minHeight: 44,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: COLORS.cardBgLight,
  },
  changePlanBtnText: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  tabContent: {
    gap: 16,
  },
  activePlanHeroBox: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.4)',
    padding: 14,
    gap: 6,
  },
  activePlanHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activePlanHeroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  activePlanHeroTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  activePlanHeroBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  activePlanHeroBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    // Badge fill (planMeta.badgeColor) is bright in both themes.
    color: '#171717',
  },
  activePlanHeroCountdown: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  activePlanHeroExpiry: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  comparisonCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 14,
    gap: 10,
  },
  compHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
    paddingBottom: 8,
  },
  compHeaderTitle: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
  },
  compHeaderFree: {
    width: 98,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  compHeaderPro: {
    width: 106,
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.accentPrimary,
    textAlign: 'center',
  },
  compRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
  },
  compFeature: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textSecondary,
    paddingRight: 4,
  },
  compFeatureAccent: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  compFree: {
    width: 98,
    fontSize: 10,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  compProWrap: {
    width: 106,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingLeft: 4,
  },
  compPro: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.8,
    marginTop: 4,
  },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 16,
    gap: 12,
    position: 'relative',
    overflow: 'hidden',
  },
  planCardSelected: {
    borderColor: COLORS.accentPrimary,
    backgroundColor: COLORS.cardBgLight,
  },
  popularCardHighlight: {
    borderColor: 'rgba(34, 211, 238, 0.45)',
  },
  popularBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    backgroundColor: COLORS.accentPrimary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderBottomLeftRadius: 8,
  },
  popularBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  planRadioCol: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: COLORS.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleSelected: {
    borderColor: COLORS.accentPrimary,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.accentPrimary,
  },
  planTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  planSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  planPriceCol: {
    alignItems: 'flex-end',
  },
  planPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  planPeriod: {
    fontSize: 10,
    color: COLORS.textMuted,
  },
  actionSection: {
    marginTop: 10,
    gap: 12,
  },
  ctaBtn: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  ctaGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryTextBtn: {
    minHeight: 44,
    alignItems: 'center',
    paddingVertical: 6,
  },
  secondaryText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  deviceIdCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 16,
    gap: 8,
  },
  deviceIdHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deviceIdTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  deviceIdSub: {
    fontSize: 11,
    color: COLORS.textMuted,
    lineHeight: 16,
  },
  deviceCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  deviceCodeText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.accentPrimary,
    letterSpacing: 1.2,
  },
  deviceCopyBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBgLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    gap: 5,
  },
  deviceCopyText: {
    fontSize: 11,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  inputCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 16,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  textInput: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  devKeyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    padding: 8,
    backgroundColor: 'rgba(251, 191, 36, 0.1)',
    borderRadius: 8,
  },
  devKeyLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.warning,
  },
  devKeyValue: {
    fontSize: 11,
    color: COLORS.warning,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  activeStatusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
    padding: 14,
    gap: 12,
  },
  activeStatusTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.success,
  },
  activeStatusSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  deactivateBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: 'rgba(251, 113, 133, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(251, 113, 133, 0.3)',
  },
  deactivateText: {
    fontSize: 11,
    color: COLORS.danger,
    fontWeight: '700',
  },
  channelCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 14,
    gap: 12,
    marginBottom: 8,
  },
  channelCardSelected: {
    borderColor: COLORS.accentPrimary,
    backgroundColor: COLORS.cardBgLight,
  },
  channelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  channelName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  channelBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  channelBadgeText: {
    fontSize: 9,
    fontWeight: '800',
  },
  accountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    gap: 8,
  },
  accountNumberLabel: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginBottom: 2,
  },
  accountNumberValue: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.accentPrimary,
    letterSpacing: 0.8,
  },
  accountTitleValue: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  copyPill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBgLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    gap: 4,
  },
  copyPillText: {
    fontSize: 11,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  proofSummary: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
    gap: 4,
  },
  proofSummaryTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
    marginBottom: 2,
  },
  proofSummaryLine: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});

