import * as Updates from 'expo-updates';

/**
 * Small JS/UI over-the-air updates, self-hosted on looknow.cyou
 * (Expo Updates protocol v1, code-signed manifests).
 *
 * Safety rules:
 * - Never blocks startup: the native client is configured with
 *   fallbackToCacheTimeout 0, and this check runs after launch.
 * - Any failure (offline, bad manifest, signature mismatch) is
 *   swallowed and the currently running bundle keeps working.
 * - Native changes (icon, SDK, permissions) still ship as a full
 *   APK through the existing in-app update checker; OTA only
 *   applies to bundles built for the same runtimeVersion.
 */
export type OtaCheckResult =
  | { status: 'downloaded' }
  | { status: 'none' }
  | { status: 'disabled' }
  | { status: 'error' };

let inFlight: Promise<OtaCheckResult> | null = null;

export function checkAndFetchOtaUpdate(): Promise<OtaCheckResult> {
  if (__DEV__ || !Updates.isEnabled) {
    return Promise.resolve({ status: 'disabled' });
  }
  if (inFlight) return inFlight;
  inFlight = (async (): Promise<OtaCheckResult> => {
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) return { status: 'none' };
      const fetched = await Updates.fetchUpdateAsync();
      return fetched.isNew ? { status: 'downloaded' } : { status: 'none' };
    } catch {
      // Offline or server/signature problem: keep running current bundle.
      return { status: 'error' };
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

export async function reloadForOtaUpdate(): Promise<void> {
  try {
    await Updates.reloadAsync();
  } catch {
    // If reload fails the downloaded update applies on next cold start.
  }
}
