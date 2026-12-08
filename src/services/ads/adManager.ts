import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getIsPro } from '../../store/useProStore';
import { getCachedRemoteConfig } from '../api/backendClient';
import { showAppAlert } from '../../components/AppAlert';
import { loadAdsSdk, type GoogleMobileAdsModule } from './adsSdk';

/**
 * AdMob integration: real units in production, Google TestIds in dev/test mode.
 *
 * Model (Suhail): free users get N downloads (default 3, remote-configurable),
 * then a rewarded ad unlocks N more. Pro = unlimited, ad-free.
 * Banner stays in AdBannerSlot. Interstitial is only a fallback when a
 * rewarded ad is unavailable, so the user is never stuck forever.
 *
 * The native SDK is required lazily and only off-web: importing
 * react-native-google-mobile-ads on web (or in Expo Go, where the native
 * module is absent) would crash, so every entry point guards for that.
 * Skip / mute / close controls on fullscreen ads are provided by the
 * AdMob SDK's own UI.
 */

const STORAGE_AD_DOWNLOADS_COUNT_KEY = '@omnisaver_ad_downloads_count_v1';
const STORAGE_DOWNLOAD_CREDITS_KEY = '@omnisaver_download_credits_v1';
const STORAGE_POINTS_KEY = '@omnisaver_reward_points_v1';
const STORAGE_REWARD_HISTORY_KEY = '@omnisaver_reward_history_v1';
const STORAGE_LAST_CHECKIN_KEY = '@omnisaver_last_checkin_v1';
/** Points are in-app only: downloads now, possible Pro discount later. No cash value. */
export const POINTS_PER_REWARDED_AD = 10;
export const POINTS_PER_CHECKIN = 5;
export const POINTS_REDEEM_COST = 50;
export const DAILY_CHECKIN_CREDITS = 1;

export interface RewardHistoryEntry {
  id: string;
  ts: number;
  type: 'rewarded_ad' | 'daily_checkin' | 'points_redeem' | 'download_unlock';
  label: string;
  creditsDelta: number;
  pointsDelta: number;
}
const DEFAULT_DOWNLOADS_PER_AD = 3;
const INTERSTITIAL_MIN_COOLDOWN_MS = 45 * 1000;
const AD_LOAD_TIMEOUT_MS = 15 * 1000;
// Google's public test publisher. Remote IDs from this publisher are test
// IDs, not real ones, so they never override the built-in TestIds.
const GOOGLE_TEST_PUBLISHER = 'ca-app-pub-3940256099942544';

type AdKind = 'banner' | 'interstitial' | 'rewarded';

interface AdManagerState {
  totalDownloadsCompleted: number;
  /** Downloads the free user can still start before the next rewarded ad. */
  downloadCredits: number;
  pointsBalance: number;
  rewardHistory: RewardHistoryEntry[];
  lastCheckInDate: string | null;
  lastInterstitialShownAt: number;
  isAdSdkInitialized: boolean;
}

let adState: AdManagerState = {
  totalDownloadsCompleted: 0,
  downloadCredits: DEFAULT_DOWNLOADS_PER_AD,
  pointsBalance: 0,
  rewardHistory: [],
  lastCheckInDate: null,
  lastInterstitialShownAt: 0,
  isAdSdkInitialized: false,
};

const listeners = new Set<(next: AdManagerState) => void>();

function emitState() {
  listeners.forEach((cb) => {
    try {
      cb({ ...adState });
    } catch {}
  });
}

export function getAdsSdk(): GoogleMobileAdsModule | null {
  try {
    return loadAdsSdk();
  } catch {
    return null;
  }
}

/** Real AdMob units (Suhail's account). Remote config can override them. */
export const REAL_AD_UNIT_IDS = {
  banner: 'ca-app-pub-7274527069592328/6970836980',
  interstitial: 'ca-app-pub-7274527069592328/2149368101',
  rewarded: 'ca-app-pub-7274527069592328/9836286430',
} as const;

/**
 * Test mode: dev builds, EXPO_PUBLIC_ADS_TEST_MODE=true, or remote
 * useTestAds — Google TestIds so placement/skip/mute can be checked
 * without invalid traffic on the real account.
 */
export function isTestAdMode(): boolean {
  return (
    __DEV__ ||
    process.env.EXPO_PUBLIC_ADS_TEST_MODE === 'true' ||
    remoteAdConfig()?.useTestAds === true
  );
}

function remoteAdConfig() {
  return getCachedRemoteConfig()?.adConfig ?? null;
}

export function downloadsPerAd(): number {
  const cfg = remoteAdConfig();
  const raw = cfg?.downloadsPerRewardedAd ?? cfg?.interstitialInterval;
  const n =
    typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : DEFAULT_DOWNLOADS_PER_AD;
  return Math.min(20, Math.max(1, n));
}

function adsGloballyEnabled(): boolean {
  return remoteAdConfig()?.adsEnabled !== false;
}

function isRealAdUnitId(id: string | undefined): id is string {
  return (
    typeof id === 'string' &&
    /^ca-app-pub-\d+\/\d+$/.test(id.trim()) &&
    !id.trim().startsWith(GOOGLE_TEST_PUBLISHER)
  );
}

/**
 * Unit ID for a placement: the real remote-config ID once Suhail's AdMob
 * account provides one, otherwise Google's TestIds so placement, skip and
 * mute can be checked on device right now.
 */
export function getAdUnitId(kind: AdKind): string | null {
  const sdk = getAdsSdk();
  if (!sdk) return null;
  const cfg = remoteAdConfig();
  const remoteId =
    kind === 'banner'
      ? cfg?.admobBannerId
      : kind === 'interstitial'
        ? cfg?.admobInterstitialId
        : cfg?.admobRewardedId;
  if (isTestAdMode()) {
    return kind === 'banner'
      ? sdk.TestIds.BANNER
      : kind === 'interstitial'
        ? sdk.TestIds.INTERSTITIAL
        : sdk.TestIds.REWARDED;
  }
  if (isRealAdUnitId(remoteId)) return remoteId.trim();
  return REAL_AD_UNIT_IDS[kind];
}

export function isUsingTestAds(): boolean {
  return isTestAdMode();
}

let creditsLoaded = false;

async function loadCredits(): Promise<void> {
  if (creditsLoaded) return;
  creditsLoaded = true;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_DOWNLOAD_CREDITS_KEY);
    if (raw !== null) {
      const parsed = parseInt(raw, 10);
      adState.downloadCredits = Number.isFinite(parsed) ? Math.max(0, parsed) : downloadsPerAd();
    } else {
      adState.downloadCredits = downloadsPerAd();
      await persistCredits();
    }
  } catch {}
  try {
    const [rawPoints, rawHistory, rawCheckIn] = await Promise.all([
      AsyncStorage.getItem(STORAGE_POINTS_KEY),
      AsyncStorage.getItem(STORAGE_REWARD_HISTORY_KEY),
      AsyncStorage.getItem(STORAGE_LAST_CHECKIN_KEY),
    ]);
    const pts = rawPoints ? parseInt(rawPoints, 10) : 0;
    adState.pointsBalance = Number.isFinite(pts) ? Math.max(0, pts) : 0;
    if (rawHistory) {
      const parsed = JSON.parse(rawHistory);
      if (Array.isArray(parsed)) adState.rewardHistory = parsed.slice(0, 50);
    }
    adState.lastCheckInDate = rawCheckIn;
  } catch {}
  emitState();
}

async function persistRewards(): Promise<void> {
  try {
    await AsyncStorage.multiSet([
      [STORAGE_POINTS_KEY, String(adState.pointsBalance)],
      [STORAGE_REWARD_HISTORY_KEY, JSON.stringify(adState.rewardHistory.slice(0, 50))],
      [STORAGE_LAST_CHECKIN_KEY, adState.lastCheckInDate ?? ''],
    ]);
  } catch {}
}

function addRewardHistory(entry: Omit<RewardHistoryEntry, 'id' | 'ts'>): void {
  adState.rewardHistory = [
    { ...entry, id: `rw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, ts: Date.now() },
    ...adState.rewardHistory,
  ].slice(0, 50);
}

async function persistCredits(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_DOWNLOAD_CREDITS_KEY, String(adState.downloadCredits));
  } catch {}
}

export async function grantDownloadCredits(
  amount = downloadsPerAd(),
  meta?: { type: RewardHistoryEntry['type']; label: string; pointsDelta?: number }
): Promise<number> {
  await loadCredits();
  const credits = Math.max(0, Math.floor(amount));
  adState.downloadCredits += credits;
  if (meta) {
    const pointsDelta = meta.pointsDelta ?? 0;
    adState.pointsBalance = Math.max(0, adState.pointsBalance + pointsDelta);
    addRewardHistory({ type: meta.type, label: meta.label, creditsDelta: credits, pointsDelta });
    await persistRewards();
  }
  await persistCredits();
  emitState();
  return adState.downloadCredits;
}

/** Reward Center: watch a rewarded ad, stack +N credits and points. Repeatable. */
export async function watchAdForCredits(): Promise<boolean> {
  if (getIsPro()) return true;
  const granted = await requestRewardedUnlock('download_credits');
  if (!granted) return false;
  const perAd = downloadsPerAd();
  await grantDownloadCredits(perAd, {
    type: 'rewarded_ad',
    label: `Rewarded ad · +${perAd} download credits`,
    pointsDelta: POINTS_PER_REWARDED_AD,
  });
  return true;
}

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function canCheckInToday(): boolean {
  return adState.lastCheckInDate !== todayKey();
}

/** Daily check-in: +1 download credit and points, once per calendar day. */
export async function claimDailyCheckIn(): Promise<boolean> {
  await loadCredits();
  if (!canCheckInToday()) return false;
  adState.lastCheckInDate = todayKey();
  await grantDownloadCredits(DAILY_CHECKIN_CREDITS, {
    type: 'daily_checkin',
    label: `Daily check-in · +${DAILY_CHECKIN_CREDITS} download credit`,
    pointsDelta: POINTS_PER_CHECKIN,
  });
  await persistRewards();
  emitState();
  return true;
}

/** Redeem points for download credits (points have no cash value). */
export async function redeemPointsForCredits(): Promise<boolean> {
  await loadCredits();
  if (adState.pointsBalance < POINTS_REDEEM_COST) return false;
  const perAd = downloadsPerAd();
  await grantDownloadCredits(perAd, {
    type: 'points_redeem',
    label: `Redeemed ${POINTS_REDEEM_COST} points · +${perAd} download credits`,
    pointsDelta: -POINTS_REDEEM_COST,
  });
  return true;
}

export function getDownloadCredits(): number {
  return adState.downloadCredits;
}

type FullscreenOutcome = 'rewarded' | 'closed' | 'unavailable';

let interstitialAd: ReturnType<GoogleMobileAdsModule['InterstitialAd']['createForAdRequest']> | null = null;
let interstitialLoaded = false;
let rewardedAd: ReturnType<GoogleMobileAdsModule['RewardedAd']['createForAdRequest']> | null = null;
let rewardedLoaded = false;

function preloadInterstitial(): void {
  const sdk = getAdsSdk();
  const unitId = getAdUnitId('interstitial');
  if (!sdk || !unitId || interstitialAd) return;
  try {
    const ad = sdk.InterstitialAd.createForAdRequest(unitId, {
      requestNonPersonalizedAdsOnly: true,
    });
    interstitialAd = ad;
    ad.addAdEventListener(sdk.AdEventType.LOADED, () => {
      interstitialLoaded = true;
    });
    ad.addAdEventListener(sdk.AdEventType.ERROR, () => {
      interstitialLoaded = false;
      interstitialAd = null;
    });
    ad.addAdEventListener(sdk.AdEventType.CLOSED, () => {
      interstitialLoaded = false;
      interstitialAd = null;
      preloadInterstitial();
    });
    ad.load();
  } catch {
    interstitialAd = null;
    interstitialLoaded = false;
  }
}

function preloadRewarded(): void {
  const sdk = getAdsSdk();
  const unitId = getAdUnitId('rewarded');
  if (!sdk || !unitId || rewardedAd) return;
  try {
    const ad = sdk.RewardedAd.createForAdRequest(unitId, {
      requestNonPersonalizedAdsOnly: true,
    });
    rewardedAd = ad;
    ad.addAdEventListener(sdk.RewardedAdEventType.LOADED, () => {
      rewardedLoaded = true;
    });
    ad.addAdEventListener(sdk.AdEventType.ERROR, () => {
      rewardedLoaded = false;
      rewardedAd = null;
    });
    ad.addAdEventListener(sdk.AdEventType.CLOSED, () => {
      rewardedLoaded = false;
      rewardedAd = null;
      preloadRewarded();
    });
    ad.load();
  } catch {
    rewardedAd = null;
    rewardedLoaded = false;
  }
}

async function waitForLoad(isLoaded: () => boolean): Promise<boolean> {
  const deadline = Date.now() + AD_LOAD_TIMEOUT_MS;
  while (!isLoaded() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return isLoaded();
}

/** Show the preloaded interstitial. Returns false when none could be shown. */
export async function showInterstitialIfReady(): Promise<boolean> {
  if (getIsPro() || !adsGloballyEnabled()) return false;
  if (remoteAdConfig()?.interstitialEnabled === false) return false;
  if (Date.now() - adState.lastInterstitialShownAt < INTERSTITIAL_MIN_COOLDOWN_MS) return false;

  await initializeAdManager();
  preloadInterstitial();
  if (!interstitialAd || !(await waitForLoad(() => interstitialLoaded))) return false;

  const ad = interstitialAd;
  const sdk = getAdsSdk();
  if (!sdk) return false;
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (shown: boolean) => {
      if (settled) return;
      settled = true;
      resolve(shown);
    };
    ad.addAdEventListener(sdk.AdEventType.CLOSED, () => finish(true));
    ad.addAdEventListener(sdk.AdEventType.ERROR, () => finish(false));
    adState.lastInterstitialShownAt = Date.now();
    emitState();
    ad.show().catch(() => finish(false));
  });
}

/**
 * Show a rewarded ad.
 * - 'rewarded': user earned the reward (skip/mute are SDK UI).
 * - 'closed': user closed early without earning.
 * - 'unavailable': no ad could be loaded/shown (web, Expo Go, no fill,
 *   ads remotely disabled) — callers fall back so nobody is stuck.
 */
async function showRewardedAd(): Promise<FullscreenOutcome> {
  if (!adsGloballyEnabled() || remoteAdConfig()?.rewardedEnabled === false) {
    return 'unavailable';
  }
  await initializeAdManager();
  const sdk = getAdsSdk();
  if (!sdk) return 'unavailable';
  preloadRewarded();
  if (!rewardedAd || !(await waitForLoad(() => rewardedLoaded))) return 'unavailable';

  const ad = rewardedAd;
  return new Promise<FullscreenOutcome>((resolve) => {
    let earned = false;
    let settled = false;
    const finish = (outcome: FullscreenOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };
    ad.addAdEventListener(sdk.RewardedAdEventType.EARNED_REWARD, () => {
      earned = true;
    });
    ad.addAdEventListener(sdk.AdEventType.CLOSED, () => finish(earned ? 'rewarded' : 'closed'));
    ad.addAdEventListener(sdk.AdEventType.ERROR, () =>
      finish(earned ? 'rewarded' : 'unavailable')
    );
    ad.show().catch(() => finish(earned ? 'rewarded' : 'unavailable'));
  });
}

/**
 * Rewarded unlock for premium features (4K / batch / download credits).
 * Grants when the reward is earned; when no ad is available it falls back
 * to an interstitial and still grants, so the user is never stuck forever.
 * Closing the ad early without earning does not grant.
 */
export async function requestRewardedUnlock(
  feature: '4k_download' | 'batch_download' | 'download_credits'
): Promise<boolean> {
  void feature;
  if (getIsPro()) return true;
  const outcome = await showRewardedAd();
  if (outcome === 'rewarded') return true;
  if (outcome === 'closed') return false;
  await showInterstitialIfReady().catch(() => false);
  return true;
}

/**
 * Call before starting a download. Consumes one credit and resolves true,
 * or prompts "Watch ad to unlock N more downloads / Go Pro ad-free" when
 * credits are exhausted. Pro and remotely-disabled ads always pass.
 */
export async function ensureDownloadCredit(onGoPro?: () => void): Promise<boolean> {
  if (getIsPro() || !adsGloballyEnabled()) return true;
  await loadCredits();

  if (adState.downloadCredits > 0) {
    adState.downloadCredits -= 1;
    await persistCredits();
    emitState();
    return true;
  }

  const perAd = downloadsPerAd();
  return new Promise<boolean>((resolve) => {
    showAppAlert(
      'Free downloads used',
      `Watch a short ad to unlock ${perAd} more downloads, or go Pro for unlimited ad-free downloads.`,
      [
        {
          text: `Watch ad · +${perAd} downloads`,
          onPress: async () => {
            const granted = await requestRewardedUnlock('download_credits');
            if (!granted) {
              showAppAlert(
                'Ad not finished',
                'The ad was closed before the reward, so no downloads were unlocked. Try again when ready.'
              );
              resolve(false);
              return;
            }
            await grantDownloadCredits(perAd, {
              type: 'download_unlock',
              label: `Rewarded ad · +${perAd} download credits`,
              pointsDelta: POINTS_PER_REWARDED_AD,
            });
            adState.downloadCredits = Math.max(0, adState.downloadCredits - 1);
            await persistCredits();
            emitState();
            resolve(true);
          },
        },
        {
          text: 'Go Pro · ad-free',
          onPress: () => {
            onGoPro?.();
            resolve(false);
          },
        },
        { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
      ]
    );
  });
}

let initPromise: Promise<void> | null = null;

export function initializeAdManager(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const rawCount = await AsyncStorage.getItem(STORAGE_AD_DOWNLOADS_COUNT_KEY);
      if (rawCount) {
        adState.totalDownloadsCompleted = parseInt(rawCount, 10) || 0;
      }
    } catch {}
    await loadCredits();

    // Ads must never block or crash app launch (v1.0.24 startup crash):
    // SDK init is deferred well past first paint, fully guarded, and
    // fullscreen ads preload only on demand, never at startup.
    setTimeout(() => {
      void (async () => {
        try {
          const sdk = getAdsSdk();
          if (sdk && adsGloballyEnabled() && !getIsPro()) {
            await sdk.default().initialize();
          }
        } catch {}
        adState.isAdSdkInitialized = true;
        emitState();
      })();
    }, 5000);
    emitState();
  })();
  return initPromise;
}

// Call whenever a download completes successfully (bookkeeping only;
// the credit gate runs before the download starts).
export async function recordDownloadCompletedForAds(): Promise<{
  shouldShowInterstitial: boolean;
  downloadCount: number;
  downloadCredits: number;
}> {
  adState.totalDownloadsCompleted += 1;
  const count = adState.totalDownloadsCompleted;
  try {
    await AsyncStorage.setItem(STORAGE_AD_DOWNLOADS_COUNT_KEY, String(count));
  } catch {}
  emitState();
  return {
    shouldShowInterstitial: false,
    downloadCount: count,
    downloadCredits: adState.downloadCredits,
  };
}

export function isAdEnabled(): boolean {
  return !getIsPro() && adsGloballyEnabled();
}

export function useAdManager(): AdManagerState & {
  recordDownload: typeof recordDownloadCompletedForAds;
  showInterstitial: typeof showInterstitialIfReady;
  requestRewarded: typeof requestRewardedUnlock;
  ensureCredit: typeof ensureDownloadCredit;
  watchAdForCredits: typeof watchAdForCredits;
  claimDailyCheckIn: typeof claimDailyCheckIn;
  redeemPointsForCredits: typeof redeemPointsForCredits;
  canCheckInToday: boolean;
} {
  const [state, setState] = useState<AdManagerState>(adState);

  useEffect(() => {
    listeners.add(setState);
    void initializeAdManager().then(() => setState({ ...adState }));
    return () => {
      listeners.delete(setState);
    };
  }, []);

  return {
    ...state,
    recordDownload: recordDownloadCompletedForAds,
    showInterstitial: showInterstitialIfReady,
    requestRewarded: requestRewardedUnlock,
    ensureCredit: ensureDownloadCredit,
    watchAdForCredits,
    claimDailyCheckIn,
    redeemPointsForCredits,
    canCheckInToday: canCheckInToday(),
  };
}
