import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, DownloadTask, File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import { getContentUriAsync } from 'expo-file-system/legacy';
import { formatBytesToMB, formatSpeed } from '../download/downloadTelemetry';

export interface ApkDownloadProgress {
  bytesWritten: number;
  totalBytes: number;
  percent: number;
  downloadedText: string;
  totalText: string;
  speedText: string;
}

const RESUME_STATE_KEY = '@omnisaver_apk_resume_state';
const FLAG_GRANT_READ_URI_PERMISSION = 1;

/** Exact size label from manifest bytes (MiB math, e.g. 37597030 -> "35.9 MB"). */
export function formatApkSize(fileSizeBytes?: number, fallback?: string): string | undefined {
  if (typeof fileSizeBytes === 'number' && fileSizeBytes > 0) {
    return formatBytesToMB(fileSizeBytes);
  }
  return fallback;
}

function apkFileForVersion(version: string): File {
  const dir = new Directory(Paths.document, 'updates');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return new File(dir, `OmniSaver-v${version}.apk`);
}

/**
 * Returns the cached APK file when a previous download of this exact version
 * already completed and its size matches the manifest, so tapping Update
 * again never re-downloads the whole package.
 */
export function getCachedApk(version: string, expectedBytes?: number): File | null {
  if (Platform.OS === 'web') return null;
  try {
    const file = apkFileForVersion(version);
    if (!file.exists) return null;
    const size = file.size ?? 0;
    if (expectedBytes && expectedBytes > 0) {
      return size === expectedBytes ? file : null;
    }
    return size > 10 * 1024 * 1024 ? file : null;
  } catch {
    return null;
  }
}

interface ResumeRecord {
  version: string;
  url: string;
  state: unknown;
}

async function loadResumeRecord(version: string, url: string): Promise<ResumeRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(RESUME_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ResumeRecord;
    return parsed.version === version && parsed.url === url ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Download the update APK inside the app with real progress. On failure the
 * task is paused and its resume state persisted, so a retry continues from
 * the bytes already fetched instead of restarting from zero (when the
 * server/CDN honours resume; otherwise it safely restarts).
 */
export async function downloadApkUpdate(params: {
  version: string;
  downloadUrl: string;
  expectedBytes?: number;
  onProgress: (progress: ApkDownloadProgress) => void;
}): Promise<File> {
  const { version, downloadUrl, expectedBytes, onProgress } = params;

  const cached = getCachedApk(version, expectedBytes);
  if (cached) {
    const total = expectedBytes || cached.size || 0;
    onProgress({
      bytesWritten: total,
      totalBytes: total,
      percent: 100,
      downloadedText: formatBytesToMB(total),
      totalText: formatBytesToMB(total),
      speedText: '0 KB/s',
    });
    return cached;
  }

  const destination = apkFileForVersion(version);
  let lastBytes = 0;
  let lastAt = Date.now();
  let speedBps = 0;

  const handleProgress = ({ bytesWritten, totalBytes }: { bytesWritten: number; totalBytes: number }) => {
    const now = Date.now();
    const elapsed = now - lastAt;
    if (elapsed >= 400 && bytesWritten > lastBytes) {
      speedBps = ((bytesWritten - lastBytes) / elapsed) * 1000;
      lastBytes = bytesWritten;
      lastAt = now;
    }
    const total = totalBytes > 0 ? totalBytes : expectedBytes || 0;
    onProgress({
      bytesWritten,
      totalBytes: total,
      percent: total > 0 ? Math.min(100, Math.round((bytesWritten / total) * 100)) : 0,
      downloadedText: formatBytesToMB(bytesWritten),
      totalText: total > 0 ? formatBytesToMB(total) : '-- MB',
      speedText: formatSpeed(speedBps),
    });
  };

  const resume = await loadResumeRecord(version, downloadUrl);
  if (!resume && destination.exists) {
    // Stale partial from an older attempt; start clean so the task can write.
    try { destination.delete(); } catch {}
  }
  let task: DownloadTask;
  if (resume) {
    try {
      task = DownloadTask.fromSavable(resume.state as never, { onProgress: handleProgress });
    } catch {
      task = File.createDownloadTask(downloadUrl, destination, {
        onProgress: handleProgress,
      });
    }
  } else {
    task = File.createDownloadTask(downloadUrl, destination, {
      onProgress: handleProgress,
    });
  }

  try {
    const file = resume ? await task.resumeAsync() : await task.downloadAsync();
    if (!file) {
      throw new Error('Download was paused before completion.');
    }
    const size = file.size ?? 0;
    if (expectedBytes && expectedBytes > 0 && size !== expectedBytes) {
      throw new Error(
        `Downloaded package size (${formatBytesToMB(size)}) does not match the release size (${formatBytesToMB(expectedBytes)}). Please retry.`
      );
    }
    if (size <= 0) {
      throw new Error('Downloaded package is empty. Please retry.');
    }
    await AsyncStorage.removeItem(RESUME_STATE_KEY).catch(() => {});
    return file;
  } catch (err) {
    // Persist resume state so the next attempt continues where this stopped.
    try {
      if (task.state === 'active') {
        await task.pauseAsync();
      }
      if (task.state === 'paused') {
        const record: ResumeRecord = { version, url: downloadUrl, state: task.savable() };
        await AsyncStorage.setItem(RESUME_STATE_KEY, JSON.stringify(record));
      }
    } catch {}
    throw err;
  }
}

/** Open the Android package installer for a downloaded APK (once per tap). */
export async function installApk(file: File): Promise<void> {
  if (Platform.OS !== 'android') {
    await Linking.openURL(file.uri);
    return;
  }
  const contentUri = await getContentUriAsync(file.uri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    flags: FLAG_GRANT_READ_URI_PERMISSION,
    type: 'application/vnd.android.package-archive',
  });
}
