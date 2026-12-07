import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  UPDATE_CONFIG,
  CURRENT_APP_VERSION,
  CURRENT_VERSION_CODE,
  AppReleaseManifest,
} from '../../config/updateConfig';
import { formatApkSize } from './apkUpdater';

export interface UpdateCheckResult {
  hasUpdate: boolean;
  isMandatory: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseTitle: string;
  releaseDate?: string;
  fileSize?: string;
  fileSizeBytes?: number;
  downloadUrl: string;
  changelog: string[];
}

const DISMISSED_UPDATE_KEY = '@omnisaver_dismissed_update_version';

/**
 * Compare two semver strings (e.g. "1.1.0" > "1.0.0")
 * Returns:
 *  1 if a > b
 * -1 if a < b
 *  0 if a === b
 */
export function compareVersions(a: string, b: string): number {
  const cleanA = a.replace(/[^0-9.]/g, '').split('.').map((n) => parseInt(n || '0', 10));
  const cleanB = b.replace(/[^0-9.]/g, '').split('.').map((n) => parseInt(n || '0', 10));

  const maxLength = Math.max(cleanA.length, cleanB.length);
  for (let i = 0; i < maxLength; i++) {
    const valA = cleanA[i] || 0;
    const valB = cleanB[i] || 0;
    if (valA > valB) return 1;
    if (valA < valB) return -1;
  }
  return 0;
}

/**
 * Check for updates from LookNow website API (Independent of GitHub visibility)
 */
async function fetchManifest(manifestUrl: string): Promise<AppReleaseManifest | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(manifestUrl, {
      signal: controller.signal,
      headers: {
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
        Accept: 'application/json',
      },
    });
    if (!response.ok) return null;
    const manifest = (await response.json()) as Partial<AppReleaseManifest>;
    if (!manifest || typeof manifest.version !== 'string' || !manifest.version.trim()) {
      return null;
    }
    return manifest as AppReleaseManifest;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForAppUpdates(forceCheck: boolean = false): Promise<UpdateCheckResult> {
  const currentVersion = CURRENT_APP_VERSION;

  try {
    let manifest: AppReleaseManifest | null = null;
    for (const manifestUrl of [
      UPDATE_CONFIG.remoteManifestUrl,
      UPDATE_CONFIG.fallbackManifestUrl,
    ]) {
      if (!manifestUrl) continue;
      manifest = await fetchManifest(manifestUrl);
      if (manifest) break;
    }

    if (manifest) {
      const manifestVersionCode =
        typeof manifest.versionCode === 'number' ? manifest.versionCode : 0;
      const hasUpdate =
        manifestVersionCode > CURRENT_VERSION_CODE ||
        compareVersions(manifest.version, currentVersion) > 0;
      const changelog =
        Array.isArray(manifest.changelog) && manifest.changelog.length > 0
          ? manifest.changelog.filter((entry) => typeof entry === 'string')
          : ['Performance improvements and latest video stream engine optimizations.'];

      if (hasUpdate && !forceCheck && !manifest.mandatory) {
        const dismissedVersion = await AsyncStorage.getItem(DISMISSED_UPDATE_KEY);
        if (dismissedVersion === manifest.version) {
          return {
            hasUpdate: false,
            isMandatory: false,
            currentVersion,
            latestVersion: manifest.version,
            releaseTitle: manifest.releaseTitle || `OmniSaver v${manifest.version}`,
            releaseDate: manifest.releaseDate,
            downloadUrl: manifest.downloadUrl || UPDATE_CONFIG.defaultDownloadUrl,
            fileSize: formatApkSize(manifest.fileSizeBytes, manifest.fileSize),
            fileSizeBytes: manifest.fileSizeBytes,
            changelog,
          };
        }
      }

      return {
        hasUpdate,
        isMandatory: !!manifest.mandatory,
        currentVersion,
        latestVersion: manifest.version,
        releaseTitle: manifest.releaseTitle || `OmniSaver v${manifest.version}`,
        releaseDate: manifest.releaseDate,
        downloadUrl: manifest.downloadUrl || UPDATE_CONFIG.defaultDownloadUrl,
        fileSize: formatApkSize(manifest.fileSizeBytes, manifest.fileSize),
        fileSizeBytes: manifest.fileSizeBytes,
        changelog,
      };
    }
  } catch (err) {
    console.warn('Update check failed:', err);
  }

  return {
    hasUpdate: false,
    isMandatory: false,
    currentVersion,
    latestVersion: currentVersion,
    releaseTitle: `OmniSaver v${currentVersion}`,
    downloadUrl: UPDATE_CONFIG.defaultDownloadUrl,
    changelog: [],
  };
}

/**
 * Remember dismissed update version
 */
export async function dismissUpdateVersion(version: string): Promise<void> {
  try {
    await AsyncStorage.setItem(DISMISSED_UPDATE_KEY, version);
  } catch {}
}
