import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getIsPro } from '../../store/useProStore';
import {
  fetchRewardWallet,
  getCachedRemoteConfig,
  postRewardWalletEvent,
  type ServerRewardWallet,
} from '../api/backendClient';
import {
  applyLedgerEvent,
  canCheckIn as ledgerCanCheckIn,
  createFreshLedger,
  dayKeyFor,
  effectiveNow,
  isClockRolledBack,
  MAX_DOWNLOAD_CREDITS,
  MAX_POINTS_BALANCE,
  MAX_REWARDED_GRANTS_PER_DAY,
  migrateV1Ledger,
  nextRewardGrantAt as ledgerNextRewardGrantAt,
  REWARDED_GRANT_COOLDOWN_MS,
  recoverLedger,
  touchLedger,
  verifyLedger,
  type ApplyLedgerEventResult,
  type RewardLedgerEvent,
  type RewardLedgerIntegrityStatus,
  type RewardLedgerState,
} from './rewardLedger';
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

// v2: single versioned, integrity-checked ledger record (rewardLedger.js).
// The v1 keys below are read once for migration, then deleted so deleting
// the v2 record cannot re-migrate (and re-grant) the old balance.
const STORAGE_REWARD_LEDGER_KEY = '@omnisaver_reward_ledger_v2';
const STORAGE_REWARD_LEDGER_SALT_KEY = '@omnisaver_reward_ledger_salt_v2';
const STORAGE_SERVER_MIGRATION_CLAIMED_KEY = '@omnisaver_reward_server_migration_claimed_v1';
const LEGACY_V1_KEYS = {
  downloadsCount: '@omnisaver_ad_downloads_count_v1',
  downloadCredits: '@omnisaver_download_credits_v1',
  points: '@omnisaver_reward_points_v1',
  history: '@omnisaver_reward_history_v1',
  lastCheckIn: '@omnisaver_last_checkin_v1',
} as const;
/** Points are in-app only: downloads now, possible Pro discount later. No cash value. */
export const POINTS_PER_REWARDED_AD = 10;
export const POINTS_PER_CHECKIN = 5;
export const POINTS_REDEEM_COST = 50;
export const DAILY_CHECKIN_CREDITS = 1;
export { MAX_DOWNLOAD_CREDITS, MAX_POINTS_BALANCE, MAX_REWARDED_GRANTS_PER_DAY, REWARDED_GRANT_COOLDOWN_MS };

export interface RewardHistoryEntry {
  id: string;
  ts: number;
  type: 'rewarded_ad' | 'daily_checkin' | 'points_redeem' | 'download_unlock';
  label: string;
  creditsDelta: number;
  pointsDelta: number;
}

/**
 * Structured Reward Center outcome. The UI must never collapse these into a
 * generic "ad not finished" message: a cooldown after a successful grant is
 * not an early close, and caps/unavailable states need their own copy.
 */
export type WatchAdForCreditsResult =
  | {
      status: 'success';
      creditsAdded: number;
      pointsAdded: number;
      /** True when no rewarded ad was available and the fallback path granted. */
      fallbackUsed: boolean;
      nextRewardGrantAt: number | null;
      retryAfterMs: number;
      retryAfterSeconds: number;
    }
  | { status: 'pro'; creditsAdded: 0; pointsAdded: 0 }
  | { status: 'closed_early'; creditsAdded: 0; pointsAdded: 0 }
  | {
      status: 'reward_cooldown';
      creditsAdded: 0;
      pointsAdded: 0;
      nextRewardGrantAt: number;
      retryAfterMs: number;
      retryAfterSeconds: number;
    }
  | { status: 'daily_cap'; creditsAdded: 0; pointsAdded: 0; nextRewardGrantAt: null }
  | {
      status: 'balance_cap';
      creditsAdded: 0;
      pointsAdded: 0;
      maxDownloadCredits: number;
    }
  | {
      status: 'not_applied';
      creditsAdded: 0;
      pointsAdded: 0;
      reason: string | null;
    };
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
  // ── Reward-ledger hardening (additive; existing fields unchanged) ──
  /** Ledger schema version (2). */
  ledgerVersion: number;
  /** Monotonic ledger sequence; increments on every applied event. */
  ledgerSeq: number;
  /** 'fresh' | 'migrated_v1' | 'recovered' (tamper/corruption floor) | 'ok'. */
  ledgerIntegrityStatus: RewardLedgerIntegrityStatus;
  migratedFromV1: boolean;
  clockRollbackDetected: boolean;
  maxDownloadCredits: number;
  maxPointsBalance: number;
  rewardedGrantsToday: number;
  maxRewardedGrantsPerDay: number;
  /** Epoch ms when the next stacking rewarded grant is allowed; null = daily cap reached. */
  nextRewardGrantAt: number | null;
  /** Why the last reward attempt was rejected (cooldown/cap/duplicate/...), else null. */
  lastRewardRejectionReason: string | null;
  /** Server wallet snapshot when reachable; null offline/not deployed. Local ledger stays runtime source in phase 1. */
  serverWallet: ServerRewardWallet | null;
  serverWalletSyncedAt: number | null;
}

let adState: AdManagerState = {
  totalDownloadsCompleted: 0,
  downloadCredits: DEFAULT_DOWNLOADS_PER_AD,
  pointsBalance: 0,
  rewardHistory: [],
  lastCheckInDate: null,
  lastInterstitialShownAt: 0,
  isAdSdkInitialized: false,
  ledgerVersion: 2,
  ledgerSeq: 0,
  ledgerIntegrityStatus: 'fresh',
  migratedFromV1: false,
  clockRollbackDetected: false,
  maxDownloadCredits: MAX_DOWNLOAD_CREDITS,
  maxPointsBalance: MAX_POINTS_BALANCE,
  rewardedGrantsToday: 0,
  maxRewardedGrantsPerDay: MAX_REWARDED_GRANTS_PER_DAY,
  nextRewardGrantAt: null,
  lastRewardRejectionReason: null,
  serverWallet: null,
  serverWalletSyncedAt: null,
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
  // interstitialInterval controls interstitial frequency only; it must never
  // change the rewarded-credit amount (Suhail's model is +3 by default).
  const raw = cfg?.downloadsPerRewardedAd;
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

// ──────────────────────────────────────────
// Reward ledger (v2): single integrity-checked record, serialized mutations
// ──────────────────────────────────────────

let ledger: RewardLedgerState | null = null;
let ledgerSalt: string | null = null;
let loadPromise: Promise<void> | null = null;
let mutationChain: Promise<unknown> = Promise.resolve();
let serverSyncAttempted = false;

function randomHex(bytes: number): string {
  const out: string[] = [];
  try {
    const buf = new Uint8Array(bytes);
    const cryptoObj: any = (globalThis as any).crypto;
    if (cryptoObj?.getRandomValues) {
      cryptoObj.getRandomValues(buf);
      buf.forEach((b) => out.push(b.toString(16).padStart(2, '0')));
      return out.join('');
    }
  } catch {}
  for (let i = 0; i < bytes; i++) {
    out.push(Math.floor(Math.random() * 256).toString(16).padStart(2, '0'));
  }
  return out.join('');
}

function generateEventId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${ledger?.seq ?? 0}_${randomHex(6)}`;
}

function syncStateFromLedger(): void {
  if (!ledger) return;
  const now = Date.now();
  adState.totalDownloadsCompleted = ledger.totalDownloadsCompleted;
  adState.downloadCredits = ledger.credits;
  adState.pointsBalance = ledger.points;
  adState.rewardHistory = ledger.history.map((entry) => ({
    id: entry.id,
    ts: entry.ts,
    type: entry.type as RewardHistoryEntry['type'],
    label: entry.label,
    creditsDelta: entry.creditsDelta,
    pointsDelta: entry.pointsDelta,
  }));
  adState.lastCheckInDate = ledger.lastCheckInDate;
  adState.ledgerVersion = ledger.version;
  adState.ledgerSeq = ledger.seq;
  adState.ledgerIntegrityStatus = ledger.integrityStatus;
  adState.migratedFromV1 = ledger.migratedFromV1;
  adState.clockRollbackDetected =
    isClockRolledBack(ledger, now) || ledger.lastClockRollbackAt > 0;
  adState.rewardedGrantsToday =
    ledger.counterDay < dayKeyFor(effectiveNow(ledger, now))
      ? 0
      : ledger.rewardedGrantsToday;
  adState.nextRewardGrantAt = ledgerNextRewardGrantAt(ledger, now);
}

async function persistLedger(): Promise<void> {
  if (!ledger || !ledgerSalt) return;
  try {
    await AsyncStorage.multiSet([
      [STORAGE_REWARD_LEDGER_SALT_KEY, ledgerSalt],
      [STORAGE_REWARD_LEDGER_KEY, JSON.stringify(ledger)],
    ]);
  } catch {}
}

function loadCredits(): Promise<void> {
  if (ledger) return Promise.resolve();
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const now = Date.now();
    try {
      const [rawLedger, rawSalt] = await Promise.all([
        AsyncStorage.getItem(STORAGE_REWARD_LEDGER_KEY),
        AsyncStorage.getItem(STORAGE_REWARD_LEDGER_SALT_KEY),
      ]);
      if (rawLedger !== null) {
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(rawLedger);
        } catch {}
        if (rawSalt && parsed && verifyLedger(parsed, rawSalt).ok) {
          ledgerSalt = rawSalt;
          ledger = touchLedger(parsed as RewardLedgerState, now, rawSalt);
        } else {
          // Tampered/corrupt (or salt lost): safe floor, never the edited
          // balance, never zero-blocked downloads. See rewardLedger.js.
          ledgerSalt = rawSalt && rawSalt.length >= 16 ? rawSalt : randomHex(16);
          ledger = recoverLedger(parsed, {
            now,
            salt: ledgerSalt,
            defaultCredits: downloadsPerAd(),
          });
        }
        await persistLedger();
      } else {
        const [creditsRaw, pointsRaw, historyRaw, lastCheckInRaw, totalDownloadsRaw] =
          await Promise.all([
            AsyncStorage.getItem(LEGACY_V1_KEYS.downloadCredits),
            AsyncStorage.getItem(LEGACY_V1_KEYS.points),
            AsyncStorage.getItem(LEGACY_V1_KEYS.history),
            AsyncStorage.getItem(LEGACY_V1_KEYS.lastCheckIn),
            AsyncStorage.getItem(LEGACY_V1_KEYS.downloadsCount),
          ]);
        const hasV1 =
          creditsRaw !== null ||
          pointsRaw !== null ||
          historyRaw !== null ||
          lastCheckInRaw !== null ||
          totalDownloadsRaw !== null;
        ledgerSalt = rawSalt && rawSalt.length >= 16 ? rawSalt : randomHex(16);
        if (hasV1) {
          ledger = migrateV1Ledger({
            creditsRaw,
            pointsRaw,
            historyRaw,
            lastCheckInRaw,
            totalDownloadsRaw,
            now,
            salt: ledgerSalt,
            defaultCredits: downloadsPerAd(),
          }).state;
        } else {
          ledger = createFreshLedger({
            now,
            openingCredits: downloadsPerAd(),
            salt: ledgerSalt,
          });
        }
        await persistLedger();
        if (hasV1) {
          // Delete v1 only after v2 is persisted: prevents re-migration
          // farming if the v2 record is later deleted.
          try {
            await AsyncStorage.multiRemove(Object.values(LEGACY_V1_KEYS));
          } catch {}
        }
      }
    } catch {
      // Storage unavailable: in-memory fresh ledger so downloads still work.
      ledgerSalt = ledgerSalt ?? randomHex(16);
      ledger =
        ledger ??
        createFreshLedger({ now, openingCredits: downloadsPerAd(), salt: ledgerSalt });
    }
    syncStateFromLedger();
    emitState();
  })();
  return loadPromise;
}

/** Serialize all ledger mutations (double-tap / concurrent callers). */
function mutateLedger(event: RewardLedgerEvent): Promise<ApplyLedgerEventResult> {
  const run = async (): Promise<ApplyLedgerEventResult> => {
    await loadCredits();
    const result = applyLedgerEvent(ledger!, event, Date.now(), ledgerSalt!);
    if (result.applied) {
      ledger = result.state;
      adState.lastRewardRejectionReason = null;
      await persistLedger();
    } else if (
      event.type === 'rewarded_ad' ||
      event.type === 'daily_checkin' ||
      event.type === 'points_redeem'
    ) {
      adState.lastRewardRejectionReason = result.reason;
    }
    syncStateFromLedger();
    emitState();
    return result;
  };
  const next = mutationChain.then(run, run);
  mutationChain = next.catch(() => {});
  return next;
}

/**
 * Opportunistic server-wallet sync (phase 1). Fire-and-forget and fail-soft:
 * offline, undeployed endpoints (404) or an unconfigured server secret must
 * never affect local credits or downloads. The local ledger remains the
 * runtime source until the server wallet is deployed and SSV is configured;
 * server balances are exposed via adState.serverWallet for display/audit.
 * A migrated v1 balance is claimed on the server exactly once (capped
 * server-side); fresh installs claim nothing.
 */
export async function syncRewardWallet(): Promise<ServerRewardWallet | null> {
  try {
    await loadCredits();
    let wallet = await fetchRewardWallet();
    if (!wallet) return null;
    if (ledger?.migratedFromV1) {
      const claimed = await AsyncStorage.getItem(STORAGE_SERVER_MIGRATION_CLAIMED_KEY).catch(
        () => null
      );
      if (!claimed) {
        const result = await postRewardWalletEvent({
          type: 'migration_claim',
          idempotencyKey: `migration_${ledger.createdAt}_${ledger.seq}`,
          claimedCredits: ledger.credits,
          claimedPoints: ledger.points,
        });
        if (result.ok) {
          await AsyncStorage.setItem(STORAGE_SERVER_MIGRATION_CLAIMED_KEY, '1').catch(() => {});
          wallet = result.wallet ?? wallet;
        }
      }
    }
    adState.serverWallet = wallet;
    adState.serverWalletSyncedAt = Date.now();
    emitState();
    return wallet;
  } catch {
    return null;
  }
}

function syncRewardEventToServer(
  type: 'daily_checkin' | 'points_redeem',
  idempotencyKey: string
): void {
  // Same idempotency key as the local event: server replays are duplicates,
  // never double-grants. Result only refreshes the server snapshot.
  void postRewardWalletEvent({ type, idempotencyKey })
    .then((result) => {
      if (result.ok && result.wallet) {
        adState.serverWallet = result.wallet;
        adState.serverWalletSyncedAt = Date.now();
        emitState();
      }
    })
    .catch(() => {});
}

export async function grantDownloadCredits(
  amount = downloadsPerAd(),
  meta?: { type: RewardHistoryEntry['type']; label: string; pointsDelta?: number },
  opts?: { idempotencyKey?: string }
): Promise<number> {
  const credits = Math.max(0, Math.floor(amount));
  await mutateLedger({
    id: opts?.idempotencyKey ?? generateEventId('grant'),
    type: meta?.type ?? 'grant',
    label: meta?.label ?? '',
    creditsDelta: credits,
    pointsDelta: meta?.pointsDelta ?? 0,
    recordHistory: Boolean(meta),
  });
  return adState.downloadCredits;
}

function cooldownResult(nextRewardGrantAt: number, effNow: number): WatchAdForCreditsResult {
  const retryAfterMs = Math.max(0, nextRewardGrantAt - effNow);
  return {
    status: 'reward_cooldown',
    creditsAdded: 0,
    pointsAdded: 0,
    nextRewardGrantAt,
    retryAfterMs,
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
  };
}

/** Reward Center: watch a rewarded ad, stack +N credits and points. Repeatable within cooldown/daily cap. */
export async function watchAdForCredits(): Promise<WatchAdForCreditsResult> {
  if (getIsPro()) return { status: 'pro', creditsAdded: 0, pointsAdded: 0 };
  await loadCredits();
  // Pre-check limits before showing an ad so the user never watches one
  // and then gets denied by the cooldown/daily cap/balance cap. Each limit
  // returns its own status so the UI can explain the real reason; in
  // particular, tapping again during the anti-abuse cooldown after a
  // successful grant must not be reported as "ad closed before reward".
  const now = Date.now();
  const nextAt = ledgerNextRewardGrantAt(ledger!, now);
  const effNow = effectiveNow(ledger!, now);
  if (nextAt === null) {
    adState.lastRewardRejectionReason = 'daily_reward_cap';
    syncStateFromLedger();
    emitState();
    return { status: 'daily_cap', creditsAdded: 0, pointsAdded: 0, nextRewardGrantAt: null };
  }
  if (ledger!.credits >= MAX_DOWNLOAD_CREDITS) {
    adState.lastRewardRejectionReason = 'balance_cap';
    syncStateFromLedger();
    emitState();
    return {
      status: 'balance_cap',
      creditsAdded: 0,
      pointsAdded: 0,
      maxDownloadCredits: MAX_DOWNLOAD_CREDITS,
    };
  }
  if (nextAt > effNow) {
    adState.lastRewardRejectionReason = 'reward_cooldown';
    syncStateFromLedger();
    emitState();
    return cooldownResult(nextAt, effNow);
  }

  const unlock = await requestRewardedUnlockDetailed('download_credits');
  if (!unlock.granted) {
    return { status: 'closed_early', creditsAdded: 0, pointsAdded: 0 };
  }
  const perAd = downloadsPerAd();
  const result = await mutateLedger({
    id: generateEventId('rewarded'),
    type: 'rewarded_ad',
    label: `Rewarded ad · +${perAd} download credits`,
    creditsDelta: perAd,
    pointsDelta: POINTS_PER_REWARDED_AD,
  });
  if (result.applied) {
    const nextRewardGrantAt = adState.nextRewardGrantAt;
    const retryAfterMs =
      nextRewardGrantAt === null
        ? 0
        : Math.max(0, nextRewardGrantAt - effectiveNow(ledger!, Date.now()));
    return {
      status: 'success',
      creditsAdded: result.creditsDeltaApplied,
      pointsAdded: result.pointsDeltaApplied,
      fallbackUsed: unlock.fallbackUsed,
      nextRewardGrantAt,
      retryAfterMs,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }
  if (result.reason === 'reward_cooldown') {
    const retryAt =
      result.nextAllowedAt ?? ledgerNextRewardGrantAt(ledger!, Date.now()) ?? effNow;
    return cooldownResult(retryAt, effectiveNow(ledger!, Date.now()));
  }
  if (result.reason === 'daily_reward_cap') {
    return { status: 'daily_cap', creditsAdded: 0, pointsAdded: 0, nextRewardGrantAt: null };
  }
  if (result.reason === 'balance_cap') {
    return {
      status: 'balance_cap',
      creditsAdded: 0,
      pointsAdded: 0,
      maxDownloadCredits: MAX_DOWNLOAD_CREDITS,
    };
  }
  return {
    status: 'not_applied',
    creditsAdded: 0,
    pointsAdded: 0,
    reason: result.reason,
  };
}

export function canCheckInToday(): boolean {
  if (!ledger) return true;
  return ledgerCanCheckIn(ledger, Date.now()).ok;
}

/** Daily check-in: +1 download credit and points, once per calendar day. */
export async function claimDailyCheckIn(): Promise<boolean> {
  const eventId = generateEventId('checkin');
  const result = await mutateLedger({
    id: eventId,
    type: 'daily_checkin',
    label: `Daily check-in · +${DAILY_CHECKIN_CREDITS} download credit`,
    creditsDelta: DAILY_CHECKIN_CREDITS,
    pointsDelta: POINTS_PER_CHECKIN,
  });
  if (result.applied) syncRewardEventToServer('daily_checkin', eventId);
  return result.applied;
}

/** Redeem points for download credits (points have no cash value). */
export async function redeemPointsForCredits(): Promise<boolean> {
  const perAd = downloadsPerAd();
  const eventId = generateEventId('redeem');
  const result = await mutateLedger({
    id: eventId,
    type: 'points_redeem',
    label: `Redeemed ${POINTS_REDEEM_COST} points · +${perAd} download credits`,
    creditsDelta: perAd,
    pointsDelta: -POINTS_REDEEM_COST,
  });
  if (result.applied) syncRewardEventToServer('points_redeem', eventId);
  return result.applied;
}

export function getDownloadCredits(): number {
  return adState.downloadCredits;
}

/** Ledger security status for UI/audit; see AdManagerState field docs. */
export function getRewardLedgerStatus(): {
  ledgerVersion: number;
  ledgerSeq: number;
  ledgerIntegrityStatus: RewardLedgerIntegrityStatus;
  migratedFromV1: boolean;
  clockRollbackDetected: boolean;
  rewardedGrantsToday: number;
  nextRewardGrantAt: number | null;
  lastRewardRejectionReason: string | null;
  serverWallet: ServerRewardWallet | null;
  serverWalletSyncedAt: number | null;
} {
  return {
    ledgerVersion: adState.ledgerVersion,
    ledgerSeq: adState.ledgerSeq,
    ledgerIntegrityStatus: adState.ledgerIntegrityStatus,
    migratedFromV1: adState.migratedFromV1,
    clockRollbackDetected: adState.clockRollbackDetected,
    rewardedGrantsToday: adState.rewardedGrantsToday,
    nextRewardGrantAt: adState.nextRewardGrantAt,
    lastRewardRejectionReason: adState.lastRewardRejectionReason,
    serverWallet: adState.serverWallet,
    serverWalletSyncedAt: adState.serverWalletSyncedAt,
  };
}

type FullscreenOutcome = 'rewarded' | 'closed' | 'unavailable';

// Actual native SDK initialization, tracked separately from ledger/config
// initialization. initializeAdManager() resolving must never be treated as
// proof that sdk.default().initialize() has finished: fullscreen ads loaded
// before that point can silently fail, and a Pro session at startup must not
// permanently skip initialization after the user logs out of Pro.
let sdkInitPromise: Promise<boolean> | null = null;
let sdkInitialized = false;
let deferredSdkInitScheduled = false;
let deferredSdkInitAttempted = false;

async function ensureAdsSdkInitialized(): Promise<boolean> {
  if (sdkInitialized) return true;
  if (sdkInitPromise) return sdkInitPromise;
  const sdk = getAdsSdk();
  if (!sdk || !adsGloballyEnabled()) return false;
  sdkInitPromise = (async () => {
    try {
      await Promise.race([
        sdk.default().initialize(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('AdMob SDK initialization timed out')), AD_LOAD_TIMEOUT_MS)
        ),
      ]);
      sdkInitialized = true;
      adState.isAdSdkInitialized = true;
      emitState();
      if (!serverSyncAttempted) {
        serverSyncAttempted = true;
        void syncRewardWallet();
      }
      return true;
    } catch {
      // Clear the cached attempt so the next tap/mount can retry instead of
      // being stuck with a permanently rejected/failed initialization.
      sdkInitialized = false;
      adState.isAdSdkInitialized = false;
      emitState();
      return false;
    } finally {
      sdkInitPromise = null;
    }
  })();
  return sdkInitPromise;
}

let interstitialAd: ReturnType<GoogleMobileAdsModule['InterstitialAd']['createForAdRequest']> | null = null;
let interstitialLoaded = false;
let interstitialLoadStartedAt = 0;
let rewardedAd: ReturnType<GoogleMobileAdsModule['RewardedAd']['createForAdRequest']> | null = null;
let rewardedLoaded = false;
let rewardedLoadStartedAt = 0;

function preloadInterstitial(): void {
  const sdk = getAdsSdk();
  const unitId = getAdUnitId('interstitial');
  if (!sdk || !unitId || !sdkInitialized || getIsPro() || !adsGloballyEnabled()) return;
  if (interstitialAd) {
    // Discard a stale, never-loaded request so a later tap can retry fresh.
    if (interstitialLoaded || Date.now() - interstitialLoadStartedAt < AD_LOAD_TIMEOUT_MS) return;
    interstitialAd = null;
    interstitialLoaded = false;
  }
  try {
    const ad = sdk.InterstitialAd.createForAdRequest(unitId, {
      requestNonPersonalizedAdsOnly: true,
    });
    interstitialAd = ad;
    interstitialLoaded = false;
    interstitialLoadStartedAt = Date.now();
    ad.addAdEventListener(sdk.AdEventType.LOADED, () => {
      if (interstitialAd === ad) interstitialLoaded = true;
    });
    ad.addAdEventListener(sdk.AdEventType.ERROR, () => {
      if (interstitialAd !== ad) return;
      interstitialLoaded = false;
      interstitialAd = null;
    });
    ad.addAdEventListener(sdk.AdEventType.CLOSED, () => {
      if (interstitialAd !== ad) return;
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
  if (!sdk || !unitId || !sdkInitialized || getIsPro() || !adsGloballyEnabled()) return;
  if (rewardedAd) {
    if (rewardedLoaded || Date.now() - rewardedLoadStartedAt < AD_LOAD_TIMEOUT_MS) return;
    rewardedAd = null;
    rewardedLoaded = false;
  }
  try {
    const ad = sdk.RewardedAd.createForAdRequest(unitId, {
      requestNonPersonalizedAdsOnly: true,
    });
    rewardedAd = ad;
    rewardedLoaded = false;
    rewardedLoadStartedAt = Date.now();
    ad.addAdEventListener(sdk.RewardedAdEventType.LOADED, () => {
      if (rewardedAd === ad) rewardedLoaded = true;
    });
    ad.addAdEventListener(sdk.AdEventType.ERROR, () => {
      if (rewardedAd !== ad) return;
      rewardedLoaded = false;
      rewardedAd = null;
    });
    ad.addAdEventListener(sdk.AdEventType.CLOSED, () => {
      if (rewardedAd !== ad) return;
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

async function waitForLoad(isLoaded: () => boolean, stillPending: () => boolean): Promise<boolean> {
  const deadline = Date.now() + AD_LOAD_TIMEOUT_MS;
  while (!isLoaded() && stillPending() && Date.now() < deadline) {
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
  if (!(await ensureAdsSdkInitialized())) return false;
  preloadInterstitial();
  if (
    !interstitialAd ||
    !(await waitForLoad(
      () => interstitialLoaded,
      () => interstitialAd !== null
    )) ||
    !interstitialAd
  ) {
    return false;
  }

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
    ad.addAdEventListener(sdk.AdEventType.ERROR, () => {
      if (interstitialAd === ad) {
        interstitialAd = null;
        interstitialLoaded = false;
      }
      finish(false);
    });
    adState.lastInterstitialShownAt = Date.now();
    emitState();
    ad.show().catch(() => {
      if (interstitialAd === ad) {
        interstitialAd = null;
        interstitialLoaded = false;
      }
      finish(false);
    });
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
  if (!sdk || !(await ensureAdsSdkInitialized())) return 'unavailable';
  preloadRewarded();
  if (
    !rewardedAd ||
    !(await waitForLoad(
      () => rewardedLoaded,
      () => rewardedAd !== null
    )) ||
    !rewardedAd
  ) {
    return 'unavailable';
  }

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
    ad.addAdEventListener(sdk.AdEventType.ERROR, () => {
      if (rewardedAd === ad) {
        rewardedAd = null;
        rewardedLoaded = false;
      }
      finish(earned ? 'rewarded' : 'unavailable');
    });
    ad.show().catch(() => {
      if (rewardedAd === ad) {
        rewardedAd = null;
        rewardedLoaded = false;
      }
      finish(earned ? 'rewarded' : 'unavailable');
    });
  });
}

/**
 * Rewarded unlock for premium features (4K / batch / download credits).
 * Grants when the reward is earned; when no ad is available it falls back
 * to an interstitial and still grants, so the user is never stuck forever.
 * Closing the ad early without earning does not grant.
 */
async function requestRewardedUnlockDetailed(
  feature: '4k_download' | 'batch_download' | 'download_credits'
): Promise<{ granted: boolean; fallbackUsed: boolean }> {
  void feature;
  if (getIsPro()) return { granted: true, fallbackUsed: false };
  const outcome = await showRewardedAd();
  if (outcome === 'rewarded') return { granted: true, fallbackUsed: false };
  if (outcome === 'closed') return { granted: false, fallbackUsed: false };
  await showInterstitialIfReady().catch(() => false);
  return { granted: true, fallbackUsed: true };
}

export async function requestRewardedUnlock(
  feature: '4k_download' | 'batch_download' | 'download_credits'
): Promise<boolean> {
  return (await requestRewardedUnlockDetailed(feature)).granted;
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
    const spent = await mutateLedger({
      id: generateEventId('spend'),
      type: 'download_spend',
      creditsDelta: -1,
      pointsDelta: 0,
    });
    if (spent.applied) return true;
    // Ledger said no (e.g. concurrent spend drained it): fall through to
    // the unlock prompt instead of blocking the download outright.
    if (adState.downloadCredits > 0) return true;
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
            // download_unlock is exempt from stacking cooldown/daily cap
            // (downloads stay unblocked while native ads are removed) but
            // is still capped, sequenced and idempotent in the ledger.
            await mutateLedger({
              id: generateEventId('unlock'),
              type: 'download_unlock',
              label: `Rewarded ad · +${perAd} download credits`,
              creditsDelta: perAd,
              pointsDelta: POINTS_PER_REWARDED_AD,
            });
            await mutateLedger({
              id: generateEventId('spend'),
              type: 'download_spend',
              creditsDelta: -1,
              pointsDelta: 0,
            });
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
  if (initPromise) {
    // After the deferred startup attempt, a later mount (e.g. Reward Center
    // after Pro logout) must be able to initialize the SDK on demand instead
    // of being stuck with the startup Pro-state decision for the session.
    if (deferredSdkInitAttempted && !sdkInitialized && !getIsPro() && adsGloballyEnabled()) {
      void ensureAdsSdkInitialized();
    }
    return initPromise;
  }
  initPromise = (async () => {
    await loadCredits();

    // Ads must never block or crash app launch (v1.0.24 startup crash):
    // SDK init is deferred well past first paint and fully guarded. But
    // isAdSdkInitialized is set only after initialize() actually succeeds,
    // and fullscreen paths await ensureAdsSdkInitialized() directly.
    if (!deferredSdkInitScheduled) {
      deferredSdkInitScheduled = true;
      setTimeout(() => {
        deferredSdkInitAttempted = true;
        if (!getIsPro() && adsGloballyEnabled()) {
          void ensureAdsSdkInitialized();
        } else if (!serverSyncAttempted) {
          serverSyncAttempted = true;
          void syncRewardWallet();
        }
      }, 5000);
    }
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
  await mutateLedger({
    id: generateEventId('completed'),
    type: 'download_completed',
    creditsDelta: 0,
    pointsDelta: 0,
  });
  return {
    shouldShowInterstitial: false,
    downloadCount: adState.totalDownloadsCompleted,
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
  syncRewardWallet: typeof syncRewardWallet;
  getRewardLedgerStatus: typeof getRewardLedgerStatus;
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
    syncRewardWallet,
    getRewardLedgerStatus,
  };
}
