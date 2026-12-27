import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { getApps } from 'firebase/app';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { auth } from './config';
import { apiUrl } from '../utils/apiBase';

export const ANDROID_ALERT_CHANNEL_ID = 'aimbook_reminders';

/**
 * Only call native PushNotifications.register() when google-services.json was
 * verified and bundled into the Android build. Otherwise FirebaseMessaging throws
 * a fatal IllegalStateException and crashes the app immediately on startup.
 */
export function isNativePushCompiled(): boolean {
  return Capacitor.isNativePlatform() && import.meta.env.VITE_NATIVE_PUSH_ENABLED === 'true';
}

export type PushRegistrationResult = {
  permission: NotificationPermission | 'unsupported';
  token: string | null;
  mode: 'native' | 'web' | 'none';
  nativeReady: boolean;
};

export async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  } catch {
    return null;
  }
}

async function ensureNativeChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await PushNotifications.createChannel({
      id: ANDROID_ALERT_CHANNEL_ID,
      name: 'Aimbook Reminders',
      description: 'Urgent study reminders, new tasks, and Squad updates.',
      importance: 5, // MAX: heads-up banner + sound + lock screen
      visibility: 1, // PUBLIC: visible on lock screen
      sound: 'default',
      vibration: true,
      lights: true,
      lightColor: '#1D4ED8',
    });
  } catch {
    // Ignore on unsupported Android versions
  }
}

export async function getCurrentNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (Capacitor.isNativePlatform()) {
    try {
      const status = await PushNotifications.checkPermissions();
      if (status.receive === 'granted') return 'granted';
      if (status.receive === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Attaches native Android FCM listeners ONLY when google-services.json is compiled in.
 */
export function listenForNativePushEvents(handlers: {
  onToken: (token: string) => void;
  onForegroundNotification: (title: string, body: string) => void;
  onError?: (message: string) => void;
  onReady?: () => void;
}): () => void {
  if (!isNativePushCompiled()) return () => {};

  let active = true;
  const handles: Array<{ remove: () => Promise<void> }> = [];

  void (async () => {
    await ensureNativeChannel();
    const hReg = await PushNotifications.addListener('registration', (token) => {
      if (active && token?.value) {
        handlers.onToken(token.value);
      }
    });
    const hErr = await PushNotifications.addListener('registrationError', (err) => {
      if (active) {
        handlers.onError?.(err?.error || 'Could not register this phone for push alerts.');
      }
    });
    const hRecv = await PushNotifications.addListener('pushNotificationReceived', (notif) => {
      if (!active) return;
      const title = notif.title || 'Aimbook Reminder';
      const body = notif.body || 'Check your Squad room.';
      handlers.onForegroundNotification(title, body);
    });
    if (active) {
      handles.push(hReg, hErr, hRecv);
      handlers.onReady?.();
    } else {
      await Promise.all([hReg.remove(), hErr.remove(), hRecv.remove()]);
    }
  })().catch(() => {});

  return () => {
    active = false;
    for (const h of handles) {
      void h.remove().catch(() => {});
    }
  };
}

/**
 * Requests notification permission and registers for FCM push notifications:
 * - Android APK: safely requests POST_NOTIFICATIONS permission; only calls register()
 *   when google-services.json is compiled in (prevents fatal crash!).
 * - Web/PWA: uses Firebase Web Push + /firebase-messaging-sw.js.
 */
export async function requestNotificationPermissionAndToken(): Promise<PushRegistrationResult> {
  if (Capacitor.isNativePlatform()) {
    const nativeReady = isNativePushCompiled();
    try {
      await ensureNativeChannel();
      const status = await PushNotifications.requestPermissions();
      if (status.receive === 'granted') {
        if (nativeReady) {
          await PushNotifications.register();
        }
        return { permission: 'granted', token: null, mode: 'native', nativeReady };
      }
      if (status.receive === 'denied') {
        return { permission: 'denied', token: null, mode: 'native', nativeReady };
      }
      return { permission: 'default', token: null, mode: 'native', nativeReady };
    } catch {
      return { permission: 'unsupported', token: null, mode: 'none', nativeReady: false };
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'unsupported', token: null, mode: 'none', nativeReady: false };
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, token: null, mode: 'web', nativeReady: false };
  }
  try {
    const supported = await isSupported();
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    const swReg = await registerPushServiceWorker();
    if (!supported || !vapidKey || getApps().length === 0) {
      return { permission, token: null, mode: 'web', nativeReady: false };
    }
    const messaging = getMessaging(getApps()[0]);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swReg ?? undefined,
    });
    return { permission, token: token || null, mode: 'web', nativeReady: Boolean(token) };
  } catch {
    return { permission, token: null, mode: 'web', nativeReady: false };
  }
}

/**
 * Silently refreshes an already-granted device push token on app startup.
 * Guarded by isNativePushCompiled() so APKs without google-services.json never crash.
 */
export async function syncExistingPushToken(): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    if (!isNativePushCompiled()) return null;
    try {
      const status = await PushNotifications.checkPermissions();
      if (status.receive === 'granted') {
        await ensureNativeChannel();
        await PushNotifications.register();
      }
    } catch {
      // Never crash startup on push registration errors
    }
    return null;
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return null;
  if (Notification.permission !== 'granted') return null;
  try {
    const supported = await isSupported();
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    const swReg = await registerPushServiceWorker();
    if (!supported || !vapidKey || getApps().length === 0) return null;
    const messaging = getMessaging(getApps()[0]);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swReg ?? undefined,
    });
    return token || null;
  } catch {
    return null;
  }
}

export async function fetchPushServerStatus(): Promise<boolean> {
  try {
    const res = await fetch(apiUrl('/api/push/status'));
    if (!res.ok) return false;
    const data = (await res.json()) as { configured?: boolean };
    return Boolean(data.configured);
  } catch {
    return false;
  }
}

export type PushSendOutcome = {
  configured: boolean;
  sent: number;
  failed: number;
};

export async function sendRoomPushAlert(params: {
  roomId: string;
  type: 'NUDGE' | 'COMPLETION' | 'TASK_PROPOSAL' | 'TEST_PUBLISHED';
  title: string;
  message: string;
  toUid?: string;
}): Promise<PushSendOutcome | null> {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch(apiUrl('/api/push/send'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<PushSendOutcome>;
    return {
      configured: Boolean(data.configured),
      sent: Number(data.sent || 0),
      failed: Number(data.failed || 0),
    };
  } catch {
    // Non-blocking: in-app Firestore notification already saved
    return null;
  }
}

export function showBrowserNotification(title: string, body: string) {
  if (Capacitor.isNativePlatform()) return;
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
      });
    } catch {
      // Fallback handled by in-app toast
    }
  }
}
