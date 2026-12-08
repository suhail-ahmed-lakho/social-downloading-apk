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
  timeoutMs = 6000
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
      if (res.status < 500) {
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
