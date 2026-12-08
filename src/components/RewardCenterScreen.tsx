import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, RADIUS, SPACING, registerThemeStyles } from '../theme/colors';
import { useProStore } from '../store/useProStore';
import {
  downloadsPerAd,
  POINTS_PER_CHECKIN,
  POINTS_PER_REWARDED_AD,
  POINTS_REDEEM_COST,
  DAILY_CHECKIN_CREDITS,
  REWARDED_GRANT_COOLDOWN_MS,
  useAdManager,
  type WatchAdForCreditsResult,
} from '../services/ads/adManager';
import { showAppAlert } from './AppAlert';
import { AdBannerSlot } from './AdBannerSlot';

interface RewardCenterScreenProps {
  onOpenProUpgrade: () => void;
}

function showWatchAdResult(result: WatchAdForCreditsResult): void {
  switch (result.status) {
    case 'success':
    case 'pro':
      return;
    case 'closed_early':
      showAppAlert(
        'Ad not finished',
        'The ad was closed before the reward, so no credits were added. You can try again anytime.'
      );
      return;
    case 'reward_cooldown': {
      const seconds = Math.max(1, result.retryAfterSeconds);
      showAppAlert(
        'Reward already added',
        `Your previous reward is in your balance. The next rewarded ad will be available in ${seconds} second${seconds === 1 ? '' : 's'}.`
      );
      return;
    }
    case 'daily_cap':
      showAppAlert(
        'Daily reward limit reached',
        'You have earned the maximum rewarded-ad credits for today. Come back tomorrow for more.'
      );
      return;
    case 'balance_cap':
      showAppAlert(
        'Credit balance full',
        `Your download-credit balance is already at the maximum of ${result.maxDownloadCredits}. Use some credits before earning more.`
      );
      return;
    case 'not_applied':
      showAppAlert(
        'Reward not added',
        'We could not add the reward this time. Please try again in a moment.'
      );
      return;
  }
}

/**
 * Reward Center: download credits + points balance, watch-ad stacking,
 * daily check-in, points redeem, and earned-credits history.
 * Points are in-app only (downloads / possible Pro discount later) —
 * no cash earning claims anywhere.
 */
export const RewardCenterScreen: React.FC<RewardCenterScreenProps> = ({ onOpenProUpgrade }) => {
  const pro = useProStore();
  const ads = useAdManager();
  const [busy, setBusy] = useState<'ad' | 'checkin' | 'redeem' | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const perAd = downloadsPerAd();
  const cooldownRemainingMs =
    ads.nextRewardGrantAt !== null && ads.nextRewardGrantAt > nowMs
      ? Math.min(REWARDED_GRANT_COOLDOWN_MS, ads.nextRewardGrantAt - nowMs)
      : 0;
  const cooldownRemainingSeconds = Math.ceil(cooldownRemainingMs / 1000);
  const rewardCooldownActive = cooldownRemainingMs > 0;

  useEffect(() => {
    if (!rewardCooldownActive) return;
    const timer = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(timer);
  }, [rewardCooldownActive, ads.nextRewardGrantAt]);
  const progressToRedeem = Math.min(1, ads.pointsBalance / POINTS_REDEEM_COST);
  const creditsProgress = Math.min(1, ads.downloadCredits / Math.max(1, perAd));
  const pointsNeeded = Math.max(0, POINTS_REDEEM_COST - ads.pointsBalance);
  const totalCreditsEarned = ads.rewardHistory.reduce(
    (sum, entry) => sum + Math.max(0, entry.creditsDelta),
    0
  );

  const handleWatchAd = async () => {
    if (busy || rewardCooldownActive) return;
    setBusy('ad');
    try {
      const result = await ads.watchAdForCredits();
      setNowMs(Date.now());
      showWatchAdResult(result);
    } finally {
      setBusy(null);
    }
  };

  const handleCheckIn = async () => {
    if (busy) return;
    setBusy('checkin');
    try {
      const claimed = await ads.claimDailyCheckIn();
      if (!claimed) {
        showAppAlert('Already checked in', 'Come back tomorrow for the next daily bonus.');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleRedeem = async () => {
    if (busy) return;
    setBusy('redeem');
    try {
      const redeemed = await ads.redeemPointsForCredits();
      if (!redeemed) {
        showAppAlert(
          'Not enough points',
          `You need ${POINTS_REDEEM_COST} points to redeem ${perAd} download credits. Watch ads or check in daily to earn points.`
        );
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      testID="reward-center-screen"
    >
      <Text style={styles.heading}>Reward Center</Text>
      <Text style={styles.subheading}>
        Credits unlock downloads. Points build toward bonus credits. Both stay inside OmniSaver
        and have no cash value.
      </Text>

      {pro.isPro ? (
        <View style={styles.proCard}>
          <Ionicons name="ribbon" size={22} color={COLORS.gold} />
          <View style={styles.proCopy}>
            <Text style={styles.proTitle}>OmniSaver Pro active</Text>
            <Text style={styles.proSub}>Unlimited downloads, completely ad-free.</Text>
          </View>
        </View>
      ) : null}

      {/* Balances */}
      <View style={styles.balanceRow}>
        <LinearGradient
          colors={COLORS.gradientPrimary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.balanceCard}
        >
          <Ionicons name="cloud-download" size={20} color="#FFFFFF" />
          <Text style={[styles.balanceValue, styles.balanceValueOnAccent]} testID="reward-credits-balance">
            {pro.isPro ? '∞' : ads.downloadCredits}
          </Text>
          <Text style={[styles.balanceLabel, styles.balanceLabelOnAccent]}>Download credits</Text>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${creditsProgress * 100}%` }]} />
          </View>
          <Text style={[styles.balanceHint, styles.balanceHintOnAccent]}>
            {pro.isPro ? 'Unlimited with Pro' : `${ads.downloadCredits} downloads ready`}
          </Text>
        </LinearGradient>

        <View style={[styles.balanceCard, styles.pointsCard]}>
          <Ionicons name="ticket-outline" size={20} color={COLORS.gold} />
          <Text style={styles.balanceValue} testID="reward-points-balance">
            {ads.pointsBalance}
          </Text>
          <Text style={styles.balanceLabel}>Points</Text>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                styles.progressFillGold,
                { width: `${progressToRedeem * 100}%` },
              ]}
            />
          </View>
          <Text style={styles.balanceHint}>
            {pointsNeeded === 0 ? `Ready to redeem +${perAd} credits` : `${pointsNeeded} points to +${perAd} credits`}
          </Text>
        </View>
      </View>

      <View style={styles.summaryCard}>
        <View style={styles.summaryItem}>
          <Ionicons name="shield-checkmark-outline" size={19} color={COLORS.accentPrimary} />
          <Text style={styles.summaryTitle}>Protected balance</Text>
          <Text style={styles.summaryText}>Rewards are checked before credits are added.</Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}>
          <Ionicons name="layers-outline" size={19} color={COLORS.accentPrimary} />
          <Text style={styles.summaryTitle}>{totalCreditsEarned} earned</Text>
          <Text style={styles.summaryText}>Credits stack in your recent history.</Text>
        </View>
      </View>

      {/* Actions */}
      <Pressable
        style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
        onPress={() => void handleWatchAd()}
        disabled={busy !== null || pro.isPro || rewardCooldownActive}
        accessibilityRole="button"
        accessibilityLabel={
          rewardCooldownActive
            ? `Next rewarded ad available in ${cooldownRemainingSeconds} seconds`
            : `Earn ${perAd} download credits`
        }
        accessibilityState={{
          disabled: busy !== null || pro.isPro || rewardCooldownActive,
          busy: busy === 'ad',
        }}
        testID="reward-watch-ad"
      >
        <LinearGradient
          colors={COLORS.gradientPrimary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.primaryBtnGradient}
        >
          {busy === 'ad' ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons
                name={rewardCooldownActive ? 'time-outline' : 'play-circle'}
                size={22}
                color="#FFFFFF"
              />
              <View style={styles.btnCopy}>
                <Text style={styles.primaryBtnText}>
                  {rewardCooldownActive
                    ? `Next ad in ${cooldownRemainingSeconds}s`
                    : `Earn +${perAd} download credits`}
                </Text>
                <Text style={styles.primaryBtnSub}>
                  {rewardCooldownActive
                    ? 'Your last reward was added to your balance'
                    : `+${POINTS_PER_REWARDED_AD} points · credits stack for later`}
                </Text>
              </View>
            </>
          )}
        </LinearGradient>
      </Pressable>

      <View style={styles.actionRow}>
        <Pressable
          style={({ pressed }) => [
            styles.secondaryBtn,
            (!ads.canCheckInToday || busy !== null) && styles.disabled,
            pressed && styles.pressed,
          ]}
          onPress={() => void handleCheckIn()}
          disabled={!ads.canCheckInToday || busy !== null}
          accessibilityRole="button"
          accessibilityLabel="Claim daily check-in bonus"
          accessibilityState={{ disabled: !ads.canCheckInToday || busy !== null, busy: busy === 'checkin' }}
          testID="reward-checkin"
        >
          <Ionicons name="calendar" size={20} color={COLORS.accentPrimary} />
          <Text style={styles.secondaryBtnText}>
            {ads.canCheckInToday ? 'Daily check-in' : 'Checked in today'}
          </Text>
          <Text style={styles.secondaryBtnSub}>
            +{DAILY_CHECKIN_CREDITS} credit · +{POINTS_PER_CHECKIN} points
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.secondaryBtn,
            (ads.pointsBalance < POINTS_REDEEM_COST || busy !== null) && styles.disabled,
            pressed && styles.pressed,
          ]}
          onPress={() => void handleRedeem()}
          disabled={busy !== null}
          accessibilityRole="button"
          accessibilityLabel={`Redeem ${POINTS_REDEEM_COST} points for ${perAd} download credits`}
          accessibilityState={{ disabled: busy !== null, busy: busy === 'redeem' }}
          testID="reward-redeem"
        >
          <Ionicons name="gift" size={20} color={COLORS.gold} />
          <Text style={styles.secondaryBtnText}>Redeem points</Text>
          <Text style={styles.secondaryBtnSub}>
            {POINTS_REDEEM_COST} points → +{perAd} credits
          </Text>
        </Pressable>
      </View>

      {!pro.isPro ? (
        <Pressable
          style={({ pressed }) => [styles.proBtn, pressed && styles.pressed]}
          onPress={onOpenProUpgrade}
          accessibilityRole="button"
          accessibilityLabel="Go Pro for unlimited ad-free downloads"
          testID="reward-go-pro"
        >
          <Ionicons name="ribbon" size={18} color={COLORS.gold} />
          <Text style={styles.proBtnText}>Go Pro · unlimited ad-free downloads</Text>
          <Ionicons name="chevron-forward" size={16} color={COLORS.gold} />
        </Pressable>
      ) : null}

      <AdBannerSlot placement="preview" onPress={onOpenProUpgrade} />

      {/* History */}
      <Text style={styles.sectionTitle}>Earned history</Text>
      {ads.rewardHistory.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="time-outline" size={20} color={COLORS.textMuted} />
          <Text style={styles.emptyText}>
            Nothing earned yet. Earn credits or claim today&apos;s check-in to start.
          </Text>
        </View>
      ) : (
        ads.rewardHistory.map((entry) => (
          <View key={entry.id} style={styles.historyRow}>
            <View style={styles.historyIcon}>
              <Ionicons
                name={
                  entry.type === 'daily_checkin'
                    ? 'calendar'
                    : entry.type === 'points_redeem'
                      ? 'gift'
                      : 'play-circle'
                }
                size={18}
                color={COLORS.accentPrimary}
              />
            </View>
            <View style={styles.historyCopy}>
              <Text style={styles.historyLabel}>{entry.label}</Text>
              <Text style={styles.historyDate}>
                {new Date(entry.ts).toLocaleString([], {
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </Text>
            </View>
            <View style={styles.historyDeltas}>
              {entry.creditsDelta !== 0 ? (
                <Text style={styles.historyCredits}>+{entry.creditsDelta} credits</Text>
              ) : null}
              {entry.pointsDelta !== 0 ? (
                <Text style={styles.historyPoints}>
                  {entry.pointsDelta > 0 ? '+' : ''}
                  {entry.pointsDelta} pts
                </Text>
              ) : null}
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
};

const createStyles = () => StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.lg, paddingBottom: SPACING.xxxl },
  heading: { fontSize: 24, fontWeight: '800', color: COLORS.textPrimary, letterSpacing: -0.4 },
  subheading: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
    marginTop: SPACING.xs,
    marginBottom: SPACING.lg,
  },
  proCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  proCopy: { flex: 1 },
  proTitle: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary },
  proSub: { fontSize: 12.5, color: COLORS.textSecondary, marginTop: 2 },
  balanceRow: { flexDirection: 'row', gap: SPACING.md, marginBottom: SPACING.md },
  balanceCard: {
    flex: 1,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: 4,
    minHeight: 132,
  },
  pointsCard: {
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  balanceValue: { fontSize: 32, fontWeight: '800', color: COLORS.textPrimary, marginTop: 2 },
  balanceLabel: { fontSize: 12.5, fontWeight: '700', color: COLORS.textSecondary },
  balanceHint: { fontSize: 11.5, color: COLORS.textMuted },
  balanceValueOnAccent: { color: '#FFFFFF' },
  balanceLabelOnAccent: { color: 'rgba(255,255,255,0.92)' },
  balanceHintOnAccent: { color: 'rgba(255,255,255,0.82)' },
  summaryCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  summaryItem: { flex: 1, gap: 3 },
  summaryDivider: { width: 1, backgroundColor: COLORS.cardBorder, marginHorizontal: SPACING.md },
  summaryTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.textPrimary },
  summaryText: { fontSize: 11.5, lineHeight: 15, color: COLORS.textSecondary },
  progressTrack: {
    height: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255,255,255,0.16)',
    overflow: 'hidden',
    marginVertical: 4,
  },
  progressFill: { height: '100%', borderRadius: RADIUS.pill, backgroundColor: COLORS.accentPrimary },
  progressFillGold: { backgroundColor: COLORS.gold },
  primaryBtn: { borderRadius: RADIUS.xl, overflow: 'hidden', marginBottom: SPACING.md },
  primaryBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    minHeight: 64,
  },
  btnCopy: { flex: 1 },
  primaryBtnText: { fontSize: 15.5, fontWeight: '800', color: '#FFFFFF' },
  primaryBtnSub: { fontSize: 12, color: 'rgba(255,255,255,0.82)', marginTop: 2 },
  actionRow: { flexDirection: 'row', gap: SPACING.md, marginBottom: SPACING.md },
  secondaryBtn: {
    flex: 1,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: 4,
    minHeight: 92,
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '800', color: COLORS.textPrimary },
  secondaryBtnSub: { fontSize: 11.5, lineHeight: 15, color: COLORS.textSecondary },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.88 },
  proBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.goldSoft,
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    borderRadius: RADIUS.xl,
    paddingVertical: SPACING.md,
    marginBottom: SPACING.sm,
  },
  proBtnText: { fontSize: 14, fontWeight: '800', color: COLORS.gold },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  emptyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
  },
  emptyText: { flex: 1, fontSize: 12.5, lineHeight: 17, color: COLORS.textSecondary },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  historyIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.accentSoft,
  },
  historyCopy: { flex: 1, minWidth: 0 },
  historyLabel: { fontSize: 13, fontWeight: '700', color: COLORS.textPrimary },
  historyDate: { fontSize: 11.5, color: COLORS.textMuted, marginTop: 2 },
  historyDeltas: { alignItems: 'flex-end', gap: 2 },
  historyCredits: { fontSize: 12, fontWeight: '800', color: COLORS.success },
  historyPoints: { fontSize: 11.5, fontWeight: '700', color: COLORS.gold },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});
