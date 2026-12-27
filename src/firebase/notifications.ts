import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { getApps } from 'firebase/app';

export async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  } catch {
    return null;
  }
}

export async function requestNotificationPermissionAndToken(): Promise<{
  permission: NotificationPermission | 'unsupported';
  token: string | null;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'unsupported', token: null };
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, token: null };
  }
  try {
    const supported = await isSupported();
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    if (!supported || !vapidKey || getApps().length === 0) {
      await registerPushServiceWorker();
      return { permission, token: null };
    }
    const swReg = await registerPushServiceWorker();
    const messaging = getMessaging(getApps()[0]);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swReg ?? undefined,
    });
    return { permission, token: token || null };
  } catch {
    return { permission, token: null };
  }
}

export function showBrowserNotification(title: string, body: string) {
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
