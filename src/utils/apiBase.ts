import { Capacitor } from '@capacitor/core';

// Published web app URL used by the Android APK for both zero-SHA browser login
// and server API calls (/api/admin/*, /api/ai/*, /api/catalog/*).
// Override at build time via VITE_WEB_APP_URL if you host on a custom domain.
export const DEFAULT_WEB_APP_URL = 'https://aimbook.ai.studio';

export function getWebAppOrigin(): string {
  const configured = (import.meta.env.VITE_WEB_APP_URL || '').trim();
  const candidate = configured || DEFAULT_WEB_APP_URL;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Fallback to default HTTPS origin below
  }
  return DEFAULT_WEB_APP_URL;
}

/**
 * Resolves a backend API path.
 * - On Web/PWA: keeps relative paths so requests hit the same origin.
 * - Inside the Android APK (Capacitor origin is https://localhost): routes to the published HTTPS server.
 */
export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (Capacitor.isNativePlatform()) {
    return `${getWebAppOrigin()}${normalized}`;
  }
  return normalized;
}
