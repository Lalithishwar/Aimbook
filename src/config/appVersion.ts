// Single source of truth for the installed Aimbook Android APK version.
// Bump both values before building a new release APK so installed apps detect the update.
export const APP_VERSION = '1.0.1';
export const APP_VERSION_CODE = 2;

export function isSafeHttpsUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
