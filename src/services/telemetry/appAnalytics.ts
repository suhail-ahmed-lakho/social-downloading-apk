import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CURRENT_APP_VERSION } from '../../config/updateConfig';

const PRIMARY_TELEMETRY = 'https://social-downloading-apk.suhaillakho3.workers.dev/api/track/visit';
const FALLBACK_TELEMETRY = 'https://looknow.cyou/api/track/visit';
const INSTALLATION_KEY = '@omnisaver_pro_device_id_v1';
const USER_NAME_KEY = '@omnisaver_pro_user_name_v1';

let cachedUserId: string | null = null;

function generateCleanDeviceId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let p1 = '';
  let p2 = '';
  for (let i = 0; i < 4; i++) {
    p1 += chars.charAt(Math.floor(Math.random() * chars.length));
    p2 += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `OMNI-${p1}-${p2}`;
}

export async function getOrCreateUserId(): Promise<string> {
  if (cachedUserId) return cachedUserId;
  try {
    const existing = await AsyncStorage.getItem(INSTALLATION_KEY);
    if (existing) {
      cachedUserId = existing;
      return existing;
    }
    const newId = generateCleanDeviceId();
    await AsyncStorage.setItem(INSTALLATION_KEY, newId);
    cachedUserId = newId;
    return newId;
  } catch {
    return generateCleanDeviceId();
  }
}

async function resolveDisplayName(deviceId: string): Promise<string> {
  try {
    const savedName = await AsyncStorage.getItem(USER_NAME_KEY);
    if (savedName && savedName.trim()) {
      return savedName.trim();
    }
  } catch {}
  const guestSuffix = deviceId.replace(/[^A-Z0-9]/g, '').slice(-4).toUpperCase() || '2026';
  return `Guest #${guestSuffix}`;
}

async function postWithFallback(payload: Record<string, any>): Promise<void> {
  const jsonBody = JSON.stringify(payload);
  try {
    const res = await fetch(PRIMARY_TELEMETRY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: jsonBody,
    });
    if (res.ok) return;
  } catch (_) {}

  // Fallback host
  try {
    await fetch(FALLBACK_TELEMETRY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: jsonBody,
    });
  } catch (_) {}
}

export async function trackAppLaunch(): Promise<void> {
  try {
    const userId = await getOrCreateUserId();
    const device =
      Platform.OS === 'android'
        ? 'Android Mobile'
        : Platform.OS === 'ios'
        ? 'iOS iPhone'
        : 'Web App';

    const displayName = await resolveDisplayName(userId);

    void postWithFallback({
      isApp: true,
      source: 'mobile_app',
      platform: 'mobile-app',
      deviceId: userId,
      action: 'visit',
      name: displayName,
      userName: displayName,
      appVersion: CURRENT_APP_VERSION,
      device,
      details: `Launched OmniSaver Mobile App v${CURRENT_APP_VERSION} (${displayName})`,
    });
  } catch {}
}

export async function trackAppDownload(platform: string, quality: string, format = 'video'): Promise<void> {
  try {
    const userId = await getOrCreateUserId();
    const device =
      Platform.OS === 'android'
        ? 'Android Mobile'
        : Platform.OS === 'ios'
        ? 'iOS iPhone'
        : 'Web App';

    const displayName = await resolveDisplayName(userId);

    void postWithFallback({
      isApp: true,
      source: 'mobile_app',
      platform: platform || 'universal',
      deviceId: userId,
      action: 'download',
      name: displayName,
      userName: displayName,
      appVersion: CURRENT_APP_VERSION,
      device,
      details: `Saved ${(platform || 'Media').toUpperCase()} ${quality || 'HD'} (${format})`,
    });
  } catch {}
}

