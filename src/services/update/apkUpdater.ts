import { Linking, NativeModules, Platform } from 'react-native';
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
const MAX_AUTO_RETRIES = 4;
const RETRY_DELAYS_MS = [2000, 5000, 10000, 20000];

type BgDownloaderModule = typeof import('@kesha-antonov/react-native-background-downloader');
type BgTask = Awaited<ReturnType<BgDownloaderModule['getExistingDownloadTasks']>>[number];

function getBgDownloader(): BgDownloaderModule | null {
  if (Platform.OS === 'web') return null;
  try {
    const turbo = (globalThis as unknown as {
      TurboModuleRegistry?: { get?: (name: string) => unknown };
    })?.TurboModuleRegistry;
    const hasNative = Boolean(
      turbo?.get?.('RNBackgroundDownloader') || NativeModules?.RNBackgroundDownloader
    );
    if (!hasNative) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@kesha-antonov/react-native-background-downloader') as BgDownloaderModule;
  } catch {
    return null;
  }
}

/** Exact size label from manifest bytes (MiB math, e.g. 37597030 -> "35.9 MB"). */
export function formatApkSize(fileSizeBytes?: number, fallback?: string): string | undefined {
  if (typeof fileSizeBytes === 'number' && fileSizeBytes > 0) {
    return formatBytesToMB(fileSizeBytes);
  }
  return fallback;
}

function updatesDirFile(version: string): File {
  const dir = new Directory(Paths.document, 'updates');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return new File(dir, `OmniSaver-v${version}.apk`);
}

function bgDestinationPath(version: string): string | null {
  const bg = getBgDownloader();
  const docs = bg?.directories?.documents;
  if (!docs) return null;
  const base = docs.replace(/^file:\/\//, '');
  return `${base.endsWith('/') ? base : `${base}/`}OmniSaver-v${version}.apk`;
}

function candidateFiles(version: string): File[] {
  const files = [updatesDirFile(version)];
  const bgPath = bgDestinationPath(version);
  if (bgPath) files.push(new File(`file://${bgPath}`));
  return files;
}

function exactSizeFile(version: string, expectedBytes?: number): File | null {
  for (const file of candidateFiles(version)) {
    try {
      if (!file.exists) continue;
      const size = file.size ?? 0;
      if (expectedBytes && expectedBytes > 0) {
        if (size === expectedBytes) return file;
      } else if (size > 10 * 1024 * 1024) {
        return file;
      }
    } catch {}
  }
  return null;
}

/**
 * Returns the cached APK file when a previous download of this exact version
 * already completed and its size matches the manifest, so tapping Update
 * again never re-downloads the whole package.
 */
export function getCachedApk(version: string, expectedBytes?: number): File | null {
  if (Platform.OS === 'web') return null;
  return exactSizeFile(version, expectedBytes);
}

interface ResumeRecord {
  version: string;
  url: string;
  expectedBytes?: number;
  destinationPath?: string;
  bytesDownloaded?: number;
  /** Expo fallback savable state (only when native background task unavailable). */
  state?: unknown;
  updatedAt: number;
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

async function saveResumeRecord(record: ResumeRecord): Promise<void> {
  await AsyncStorage.setItem(RESUME_STATE_KEY, JSON.stringify(record)).catch(() => {});
}

function makeProgress(
  bytesWritten: number,
  totalBytes: number,
  speedBps: number
): ApkDownloadProgress {
  return {
    bytesWritten,
    totalBytes,
    percent: totalBytes > 0 ? Math.min(100, Math.round((bytesWritten / totalBytes) * 100)) : 0,
    downloadedText: formatBytesToMB(bytesWritten),
    totalText: totalBytes > 0 ? formatBytesToMB(totalBytes) : '-- MB',
    speedText: formatSpeed(speedBps),
  };
}

/**
 * Progress from a previous (interrupted/background) attempt, so reopening
 * the update dialog shows where the download stopped instead of 0%.
 */
export async function getApkResumeProgress(params: {
  version: string;
  downloadUrl: string;
  expectedBytes?: number;
}): Promise<ApkDownloadProgress | null> {
  const { version, downloadUrl, expectedBytes } = params;
  const record = await loadResumeRecord(version, downloadUrl);
  let bytes = record?.bytesDownloaded ?? 0;
  for (const file of candidateFiles(version)) {
    try {
      if (file.exists) bytes = Math.max(bytes, file.size ?? 0);
    } catch {}
  }
  const bg = getBgDownloader();
  if (bg) {
    try {
      const tasks = await bg.getExistingDownloadTasks();
      const task = tasks.find((t) => t.id === apkTaskId(version));
      if (task) bytes = Math.max(bytes, task.bytesDownloaded || 0);
    } catch {}
  }
  if (bytes <= 0) return null;
  const total = expectedBytes || record?.expectedBytes || 0;
  if (total > 0 && bytes >= total) return null; // complete; cached path handles it
  return makeProgress(bytes, total, 0);
}

function apkTaskId(version: string): string {
  return `apk-update-${version}`;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Download the update APK inside the app with real progress.
 *
 * Primary path: the native background downloader already shipped in the APK
 * (same engine as media downloads) — the transfer keeps running with the
 * screen off or in another app, shows a system notification, survives the
 * app process being killed, and can be re-attached/resumed on reopen via
 * getExistingDownloadTasks() instead of restarting from zero. Transient
 * failures auto-retry with backoff, resuming the same task.
 *
 * Fallback (native module unavailable): expo-file-system resumable task
 * with persisted savable state + auto-retry.
 *
 * The file is only returned after exact manifest size verification.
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
    onProgress(makeProgress(total, total, 0));
    return cached;
  }

  let lastBytes = 0;
  let lastAt = Date.now();
  let speedBps = 0;
  let lastPersistAt = 0;

  const handleProgress = (bytesWritten: number, totalBytes: number) => {
    const now = Date.now();
    const elapsed = now - lastAt;
    if (elapsed >= 400 && bytesWritten > lastBytes) {
      speedBps = ((bytesWritten - lastBytes) / elapsed) * 1000;
      lastBytes = bytesWritten;
      lastAt = now;
    }
    const total = totalBytes > 0 ? totalBytes : expectedBytes || 0;
    onProgress(makeProgress(bytesWritten, total, speedBps));
    if (now - lastPersistAt >= 2000) {
      lastPersistAt = now;
      void saveResumeRecord({
        version,
        url: downloadUrl,
        expectedBytes,
        destinationPath: bgDestinationPath(version) ?? undefined,
        bytesDownloaded: bytesWritten,
        updatedAt: now,
      });
    }
  };

  const verifyAndFinish = async (file: File): Promise<File> => {
    const size = file.size ?? 0;
    if (expectedBytes && expectedBytes > 0 && size !== expectedBytes) {
      throw new Error(
        `Downloaded package size (${formatBytesToMB(size)}) does not match the release size (${formatBytesToMB(expectedBytes)}). Please retry.`
      );
    }
    if (size <= 0) throw new Error('Downloaded package is empty. Please retry.');
    await AsyncStorage.removeItem(RESUME_STATE_KEY).catch(() => {});
    onProgress(makeProgress(size, expectedBytes || size, 0));
    return file;
  };

  const bg = getBgDownloader();
  const destinationPath = bgDestinationPath(version);
  if (bg && destinationPath) {
    return downloadWithBackgroundTask({
      bg,
      version,
      downloadUrl,
      expectedBytes,
      destinationPath,
      handleProgress,
      verifyAndFinish,
    });
  }
  return downloadWithExpoFallback({
    version,
    downloadUrl,
    expectedBytes,
    handleProgress,
    verifyAndFinish,
  });
}

async function downloadWithBackgroundTask(args: {
  bg: BgDownloaderModule;
  version: string;
  downloadUrl: string;
  expectedBytes?: number;
  destinationPath: string;
  handleProgress: (bytesWritten: number, totalBytes: number) => void;
  verifyAndFinish: (file: File) => Promise<File>;
}): Promise<File> {
  const { bg, version, downloadUrl, expectedBytes, destinationPath, handleProgress, verifyAndFinish } =
    args;
  const taskId = apkTaskId(version);
  const destinationFile = new File(`file://${destinationPath}`);

  await saveResumeRecord({
    version,
    url: downloadUrl,
    expectedBytes,
    destinationPath,
    bytesDownloaded: destinationFile.exists ? destinationFile.size ?? 0 : 0,
    updatedAt: Date.now(),
  });

  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= MAX_AUTO_RETRIES; attempt += 1) {
    if (attempt > 0) await sleep(RETRY_DELAYS_MS[Math.min(attempt - 1, RETRY_DELAYS_MS.length - 1)]);
    try {
      const file = await runBackgroundTaskOnce({
        bg,
        taskId,
        version,
        downloadUrl,
        expectedBytes,
        destinationPath,
        destinationFile,
        handleProgress,
      });
      return await verifyAndFinish(file);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      // Exact-size mismatch means a corrupt/complete-but-wrong file: drop the
      // partial so the retry fetches clean bytes instead of resuming garbage.
      if (/does not match the release size/.test(lastError.message)) {
        try { if (destinationFile.exists) destinationFile.delete(); } catch {}
      }
      if (/cancel/i.test(lastError.message)) break;
    }
  }
  throw lastError ?? new Error('Update download failed. Tap Retry — it resumes from where it stopped.');
}

function runBackgroundTaskOnce(args: {
  bg: BgDownloaderModule;
  taskId: string;
  version: string;
  downloadUrl: string;
  expectedBytes?: number;
  destinationPath: string;
  destinationFile: File;
  handleProgress: (bytesWritten: number, totalBytes: number) => void;
}): Promise<File> {
  const { bg, taskId, version, downloadUrl, expectedBytes, destinationPath, destinationFile, handleProgress } =
    args;
  return new Promise<File>((resolve, reject) => {
    let settled = false;
    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      try { bg.completeHandler(taskId); } catch {}
      fn();
    };

    const attach = (task: BgTask) => {
      task
        .begin(({ expectedBytes: beginBytes }) => {
          handleProgress(task.bytesDownloaded || 0, beginBytes > 0 ? beginBytes : expectedBytes || 0);
        })
        .progress(({ bytesDownloaded, bytesTotal }) => {
          handleProgress(bytesDownloaded, bytesTotal > 0 ? bytesTotal : expectedBytes || 0);
        })
        .done(({ bytesDownloaded }) => {
          handleProgress(bytesDownloaded, expectedBytes || bytesDownloaded);
          settle(() => resolve(destinationFile));
        })
        .error(({ error, errorCode }) => {
          settle(() =>
            reject(new Error(errorCode === -1 ? 'Download cancelled.' : error || `Download error (${errorCode})`))
          );
        });
    };

    void (async () => {
      try {
        const existing = (await bg.getExistingDownloadTasks()).find((t) => t.id === taskId);
        if (existing && !existing.cancelledByUser) {
          if (existing.state === 'DONE') {
            settle(() => resolve(destinationFile));
            return;
          }
          attach(existing);
          handleProgress(existing.bytesDownloaded || 0, existing.bytesTotal || expectedBytes || 0);
          if (existing.state === 'PAUSED' || existing.state === 'FAILED' || existing.state === 'STOPPED') {
            await existing.resume();
          }
          return;
        }
        if (existing?.cancelledByUser) {
          try { await existing.stop(); } catch {}
        }
        const task = bg.createDownloadTask({
          id: taskId,
          url: downloadUrl,
          destination: destinationPath,
          metadata: {
            kind: 'apk-update',
            version,
            url: downloadUrl,
            expectedBytes: expectedBytes || 0,
            destinationPath,
          },
          notificationTitle: `OmniSaver v${version} update`,
        });
        attach(task);
        task.start();
      } catch (err) {
        settle(() => reject(err instanceof Error ? err : new Error(String(err))));
      }
    })();
  });
}

async function downloadWithExpoFallback(args: {
  version: string;
  downloadUrl: string;
  expectedBytes?: number;
  handleProgress: (bytesWritten: number, totalBytes: number) => void;
  verifyAndFinish: (file: File) => Promise<File>;
}): Promise<File> {
  const { version, downloadUrl, expectedBytes, handleProgress, verifyAndFinish } = args;
  const destination = updatesDirFile(version);
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_AUTO_RETRIES; attempt += 1) {
    if (attempt > 0) await sleep(RETRY_DELAYS_MS[Math.min(attempt - 1, RETRY_DELAYS_MS.length - 1)]);
    const resume = await loadResumeRecord(version, downloadUrl);
    let task: DownloadTask;
    if (resume?.state) {
      try {
        task = DownloadTask.fromSavable(resume.state as never, {
          onProgress: ({ bytesWritten, totalBytes }) => handleProgress(bytesWritten, totalBytes),
        });
      } catch {
        task = File.createDownloadTask(downloadUrl, destination, {
          onProgress: ({ bytesWritten, totalBytes }) => handleProgress(bytesWritten, totalBytes),
        });
      }
    } else {
      // No savable state: a leftover partial cannot be Range-resumed by this
      // engine, so start clean rather than appending corrupt bytes.
      if (destination.exists && (destination.size ?? 0) !== expectedBytes) {
        try { destination.delete(); } catch {}
      }
      task = File.createDownloadTask(downloadUrl, destination, {
        onProgress: ({ bytesWritten, totalBytes }) => handleProgress(bytesWritten, totalBytes),
      });
    }
    try {
      const file = resume?.state ? await task.resumeAsync() : await task.downloadAsync();
      if (!file) throw new Error('Download was paused before completion.');
      return await verifyAndFinish(file);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      try {
        if (task.state === 'active') await task.pauseAsync();
        if (task.state === 'paused') {
          await saveResumeRecord({
            version,
            url: downloadUrl,
            expectedBytes,
            bytesDownloaded: destination.exists ? destination.size ?? 0 : 0,
            state: task.savable(),
            updatedAt: Date.now(),
          });
        }
      } catch {}
      if (/does not match the release size/.test(lastError.message)) {
        try { if (destination.exists) destination.delete(); } catch {}
        await AsyncStorage.removeItem(RESUME_STATE_KEY).catch(() => {});
      }
    }
  }
  throw lastError ?? new Error('Update download failed. Tap Retry — it resumes from where it stopped.');
}

/** Open the Android package installer for a downloaded APK (once per tap). */
export async function installApk(file: File, expectedBytes?: number): Promise<void> {
  const size = file.size ?? 0;
  if (expectedBytes && expectedBytes > 0 && size !== expectedBytes) {
    throw new Error(
      `Package is incomplete (${formatBytesToMB(size)} of ${formatBytesToMB(expectedBytes)}). Download it again before installing.`
    );
  }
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
