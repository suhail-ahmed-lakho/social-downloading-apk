import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getOrCreateUserId } from '../telemetry/appAnalytics';
import { CURRENT_APP_VERSION } from '../../config/updateConfig';

export const PRIMARY_BACKEND_URL = 'https://social-downloading-apk.suhaillakho3.workers.dev';
export const FALLBACK_BACKEND_URL = 'https://looknow.cyou';
export const BACKEND_BASE_URL = PRIMARY_BACKEND_URL;

async function fetchBackendWithFallback(
  path: string,
  options: RequestInit,
  timeoutMs = 6000,
  // New endpoints may exist on only one host until both are deployed;
  // reward-wallet calls opt into trying the fallback host on 404 too.
  retryOn404 = false
): Promise<Response> {
  const hosts = [PRIMARY_BACKEND_URL, FALLBACK_BACKEND_URL];
  let lastError: any = null;

  for (const host of hosts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${host}${path}`, {
        ...options,
        signal: controller.signal,
      });
      if (res.status < 500 && !(retryOn404 && res.status === 404)) {
        return res;
      }
      lastError = new Error(`Server returned ${res.status}`);
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error('All backend endpoints failed');
}

export interface RemotePaymentDetails {
  easypaisa: { title: string; accountNo: string };
  nayapay: { title: string; accountId: string };
  bankIban: { bank: string; title: string; iban: string };
  whatsappNumber: string;
}

export interface RemoteAdConfig {
  adsEnabled: boolean;
  bannerEnabled: boolean;
  interstitialEnabled: boolean;
  rewardedEnabled: boolean;
  interstitialInterval: number;
  /** Free downloads unlocked per rewarded ad (default 3). */
  downloadsPerRewardedAd?: number;
  /** Real AdMob unit IDs; until set, Google test ads are shown. */
  admobBannerId?: string;
  admobInterstitialId?: string;
  admobRewardedId?: string;
  /** Force Google test ads in production (placement/skip/mute checks). */
  useTestAds?: boolean;
}

export interface RemoteVersionConfig {
  latestVersion: string;
  versionCode: number;
  apkDownloadUrl: string;
  forceUpdate: boolean;
  releaseNotes: string[];
}

export interface RemoteAppConfig {
  paymentDetails: RemotePaymentDetails;
  adConfig: RemoteAdConfig;
  versionConfig: RemoteVersionConfig;
  proPricing: {
    monthly: number;
    quarterly: number;
    yearly: number;
  };
}

let cachedRemoteConfig: RemoteAppConfig | null = null;
let cachedRemoteConfigAt = 0;
let remoteConfigInFlight: Promise<RemoteAppConfig | null> | null = null;
const REMOTE_CONFIG_TTL_MS = 10 * 60 * 1000;

// Fetch live remote configuration from backend API with dual-host fallback
export async function fetchRemoteAppConfig(): Promise<RemoteAppConfig | null> {
  if (cachedRemoteConfig && Date.now() - cachedRemoteConfigAt < REMOTE_CONFIG_TTL_MS) {
    return cachedRemoteConfig;
  }
  if (remoteConfigInFlight) return remoteConfigInFlight;
  remoteConfigInFlight = (async () => {
  try {
    const res = await fetchBackendWithFallback(
      '/api/app/config',
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'OmniSaver-Mobile-App',
        },
      },
      6000
    );

    if (res.ok) {
      const data = await res.json();
      cachedRemoteConfig = data;
      cachedRemoteConfigAt = Date.now();
      return data;
    }
  } catch {
    // Non-fatal, offline fallback
  }
  return cachedRemoteConfig;
  })();
  try {
    return await remoteConfigInFlight;
  } finally {
    remoteConfigInFlight = null;
  }
}

export function getCachedRemoteConfig(): RemoteAppConfig | null {
  return cachedRemoteConfig;
}

// Verify License Key or Transaction ID (TID) with central backend database
export async function verifyLicenseWithBackend(
  code: string,
  deviceId: string,
  planType?: 'monthly' | 'quarterly' | 'yearly',
  senderPhone?: string
): Promise<{
  valid: boolean;
  planType?: 'monthly' | 'quarterly' | 'yearly';
  expiresAt?: number;
  message?: string;
  error?: string;
}> {
  try {
    const finalDevId = deviceId || (await getOrCreateUserId());
    const res = await fetchBackendWithFallback(
      '/api/app/license/verify',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          code,
          key: code,
          tid: code,
          deviceId: finalDevId,
          planType,
          senderPhone,
        }),
      },
      7000
    );

    if (res.ok) {
      const data = await res.json();
      return {
        valid: Boolean(data.valid),
        planType: data.planType,
        expiresAt: data.expiresAt,
        message: data.message,
        error: data.error,
      };
    } else {
      const errData = await res.json().catch(() => ({}));
      return {
        valid: false,
        error: errData.error || 'License verification rejected by server.',
      };
    }
  } catch {
    return {
      valid: false,
      error: 'NETWORK_OFFLINE',
    };
  }
}

let lastHeartbeatAt = 0;

// Send lightweight privacy-safe mobile telemetry
export async function sendMobileTelemetry(payload: {
  action: 'heartbeat' | 'download' | 'extract' | 'login';
  platform?: string;
  deviceId?: string;
  userName?: string;
  isPro?: boolean;
  details?: string;
  appVersion?: string;
  expoPushToken?: string | null;
  metadata?: Record<string, any>;
}): Promise<void> {
  // Heartbeats are best-effort analytics; never let repeated foreground
  // events turn into a stream of network calls.
  if (payload.action === 'heartbeat') {
    const now = Date.now();
    if (now - lastHeartbeatAt < 60_000) return;
    lastHeartbeatAt = now;
  }
  try {
    const devId = payload.deviceId || (await getOrCreateUserId());
    let resolvedName = payload.userName;
    if (!resolvedName) {
      try {
        const saved = await AsyncStorage.getItem('@omnisaver_pro_user_name_v1');
        if (saved && saved.trim()) resolvedName = saved.trim();
      } catch {}
    }
    let pushToken = payload.expoPushToken;
    if (!pushToken) {
      try {
        pushToken = await AsyncStorage.getItem('@omnisaver_expo_push_token_v1');
      } catch {}
    }

    void fetchBackendWithFallback(
      '/api/app/telemetry',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: 'mobile_app',
          appVersion: payload.appVersion || CURRENT_APP_VERSION,
          os: Platform.OS,
          ...payload,
          deviceId: devId,
          userName: resolvedName || undefined,
          expoPushToken: pushToken || undefined,
        }),
      },
      5000
    ).catch(() => {});
  } catch {}
}

export interface ServerDeviceNotification {
  id: string;
  deviceId: string;
  title: string;
  body: string;
  category: 'system' | 'announcement' | 'download';
  action?: string;
  planType?: string;
  expiresAt?: number;
  createdAt: number;
}

export interface DeviceLicenseSyncResponse {
  success: boolean;
  hasLicense: boolean;
  isPro: boolean;
  status: 'active' | 'pending' | 'revoked' | 'expired' | 'none';
  planType: 'free' | 'monthly' | 'quarterly' | 'yearly';
  expiresAt?: number;
  licenseKey?: string;
  notifications?: ServerDeviceNotification[];
}

// Sync live PRO license status & device notifications from central backend
export async function fetchDeviceLicenseStatus(deviceId: string): Promise<DeviceLicenseSyncResponse | null> {
  try {
    const devId = (deviceId || (await getOrCreateUserId())).trim();
    const res = await fetchBackendWithFallback(
      `/api/app/license/status?deviceId=${encodeURIComponent(devId)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'OmniSaver-Mobile-App',
        },
      },
      6000
    );
    if (res.ok) {
      return (await res.json()) as DeviceLicenseSyncResponse;
    }
  } catch {}
  return null;
}

// ──────────────────────────────────────────
// Server reward wallet (phase 1: opportunistic, fail-soft)
// ──────────────────────────────────────────
// The server wallet (website repo app/lib/rewardWallet.ts) is authoritative
// for events it accepts, but the app must keep working offline and before
// the endpoints are deployed, so every call here fails soft and downloads
// never depend on it. Identity is a high-entropy install ID plus a random
// device secret generated on-device (no embedded/shared secret); the server
// stores only a hash of the secret and issues a short-lived HMAC token
// bound to the install ID. The legacy OMNI-XXXX-XXXX device ID is sent only
// as a label — it is low-entropy and shared via telemetry, so it must never
// be treated as a credential.

const REWARD_INSTALL_ID_KEY = '@omnisaver_reward_install_id_v1';
const REWARD_DEVICE_SECRET_KEY = '@omnisaver_reward_device_secret_v1';
const REWARD_WALLET_TOKEN_KEY = '@omnisaver_reward_wallet_token_v1';

export interface ServerRewardWallet {
  installId: string;
  credits: number;
  points: number;
  seq: number;
  maxCredits: number;
  maxPoints: number;
  lastCheckInDay: string | null;
  migrated: boolean;
  updatedAt: number;
}

export interface RewardWalletEventResult {
  ok: boolean;
  duplicate?: boolean;
  wallet?: ServerRewardWallet;
  error?: string;
  code?: string;
  nextAllowedAt?: number | null;
}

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
  // Hermes may not expose WebCrypto; Math.random is weaker, which is one
  // reason server-side rate limits/caps matter. Never use this for money.
  for (let i = 0; i < bytes; i++) {
    out.push(Math.floor(Math.random() * 256).toString(16).padStart(2, '0'));
  }
  return out.join('');
}

let rewardCredentialsCache: { installId: string; deviceSecret: string } | null = null;

export async function getOrCreateRewardCredentials(): Promise<{
  installId: string;
  deviceSecret: string;
}> {
  if (rewardCredentialsCache) return rewardCredentialsCache;
  try {
    const [installId, deviceSecret] = await Promise.all([
      AsyncStorage.getItem(REWARD_INSTALL_ID_KEY),
      AsyncStorage.getItem(REWARD_DEVICE_SECRET_KEY),
    ]);
    if (installId && deviceSecret) {
      rewardCredentialsCache = { installId, deviceSecret };
      return rewardCredentialsCache;
    }
    const created = {
      installId: installId || `inst_${randomHex(16)}`,
      deviceSecret: deviceSecret || randomHex(32),
    };
    await AsyncStorage.multiSet([
      [REWARD_INSTALL_ID_KEY, created.installId],
      [REWARD_DEVICE_SECRET_KEY, created.deviceSecret],
    ]);
    rewardCredentialsCache = created;
    return created;
  } catch {
    // Storage failure: ephemeral credentials; server wallet just won't
    // persist across launches. Local ledger/downloads are unaffected.
    rewardCredentialsCache = {
      installId: `inst_${randomHex(16)}`,
      deviceSecret: randomHex(32),
    };
    return rewardCredentialsCache;
  }
}

async function storeRewardWalletToken(token: string | null): Promise<void> {
  try {
    if (token) await AsyncStorage.setItem(REWARD_WALLET_TOKEN_KEY, token);
    else await AsyncStorage.removeItem(REWARD_WALLET_TOKEN_KEY);
  } catch {}
}

async function getStoredRewardWalletToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(REWARD_WALLET_TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Register (or re-authenticate) this install and cache the wallet token. */
export async function registerRewardWallet(): Promise<{
  wallet: ServerRewardWallet;
  token: string;
} | null> {
  try {
    const { installId, deviceSecret } = await getOrCreateRewardCredentials();
    const legacyDeviceId = await getOrCreateUserId().catch(() => undefined);
    const res = await fetchBackendWithFallback(
      '/api/app/rewards/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ installId, deviceSecret, legacyDeviceId }),
      },
      6000,
      true
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data?.token || !data?.wallet) return null;
    await storeRewardWalletToken(data.token);
    return { wallet: data.wallet as ServerRewardWallet, token: data.token };
  } catch {
    return null;
  }
}

async function rewardWalletRequest(
  path: string,
  options: RequestInit
): Promise<Response | null> {
  try {
    let token = await getStoredRewardWalletToken();
    if (!token) {
      const registered = await registerRewardWallet();
      token = registered?.token ?? null;
      if (!token) return null;
    }
    const doFetch = (bearer: string) =>
      fetchBackendWithFallback(
        path,
        {
          ...options,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${bearer}`,
            ...(options.headers || {}),
          },
        },
        6000,
        true
      );
    let res = await doFetch(token);
    if (res.status === 401) {
      // Token expired/revoked: re-register once. Event posts carry an
      // idempotency key, so this retry can never double-grant.
      await storeRewardWalletToken(null);
      const registered = await registerRewardWallet();
      if (!registered) return res;
      res = await doFetch(registered.token);
    }
    return res;
  } catch {
    return null;
  }
}

export async function fetchRewardWallet(): Promise<ServerRewardWallet | null> {
  const res = await rewardWalletRequest('/api/app/rewards/wallet', { method: 'GET' });
  if (!res?.ok) return null;
  const data = await res.json().catch(() => null);
  return (data?.wallet as ServerRewardWallet) ?? null;
}

/**
 * Post a server-authoritative reward event. Only check-in, points redeem
 * and the one-time migration claim are accepted from the client; rewarded-ad
 * grants require AdMob SSV on the server and are rejected here by design.
 */
export async function postRewardWalletEvent(params: {
  type: 'daily_checkin' | 'points_redeem' | 'migration_claim';
  idempotencyKey: string;
  claimedCredits?: number;
  claimedPoints?: number;
}): Promise<RewardWalletEventResult> {
  const res = await rewardWalletRequest('/api/app/rewards/events', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (!res) return { ok: false, error: 'NETWORK_OFFLINE' };
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      error: data?.error || `Server returned ${res.status}`,
      code: data?.code,
      nextAllowedAt: data?.nextAllowedAt ?? null,
    };
  }
  return {
    ok: true,
    duplicate: Boolean(data?.duplicate),
    wallet: data?.wallet as ServerRewardWallet | undefined,
  };
}
