// Single source of truth for the installed Aimbook Android APK version.
// Bump both values before building a new release APK so installed apps detect the update.
export const APP_VERSION = '1.0.5';
export const APP_VERSION_CODE = 6;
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
