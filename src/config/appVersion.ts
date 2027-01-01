import type { AppUpdateInfo } from '../types';

// Single source of truth for the installed Aimbook Android APK version.
// Bump both values before building a new release APK so installed apps detect the update.
export const APP_VERSION = '1.0.6';
export const APP_VERSION_CODE = 7;
export const DEFAULT_APK_DOWNLOAD_URL =
  'https://github.com/Lalithishwar/Aimbook/releases/latest/download/Aimbook.apk';

export function isSafeHttpsUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Selects the newest valid app update across multiple sources (Firestore live config,
 * Firestore read, or Express API fallback) strictly newer than the installed build code.
 */
export function pickBestAppUpdate(
  candidates: Array<Partial<AppUpdateInfo> | null | undefined>,
  installedVersionCode: number = APP_VERSION_CODE,
): AppUpdateInfo | null {
  let best: AppUpdateInfo | null = null;
  for (const data of candidates) {
    if (!data || typeof data !== 'object') continue;
    const code = Number(data.latestVersionCode || 0);
    const url = typeof data.apkDownloadUrl === 'string' ? data.apkDownloadUrl.trim() : '';
    if (!Number.isFinite(code) || Math.round(code) <= installedVersionCode) continue;
    if (!isSafeHttpsUrl(url)) continue;
    const roundedCode = Math.round(code);
    if (!best || roundedCode > best.latestVersionCode) {
      best = {
        latestVersion: (data.latestVersion || `${roundedCode}.0`).trim(),
        latestVersionCode: roundedCode,
        apkDownloadUrl: url,
        releaseNotes: typeof data.releaseNotes === 'string' ? data.releaseNotes.trim() : '',
        forceUpdate: Boolean(data.forceUpdate),
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
      };
    }
  }
  return best;
}
