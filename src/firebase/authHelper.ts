import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import {
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut as fbSignOut,
  type UserCredential,
} from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from './config';
import { primeDbAvatarCache } from '../components/AvatarImage';
import { DB_AVATAR_PREFIX } from '../utils/profileAvatars';

// Published web app URL used for zero-SHA browser Google Sign-In handoff inside the Android APK.
// Can be overridden at build time via VITE_WEB_APP_URL if you host on your own domain.
const DEFAULT_WEB_APP_URL =
  'https://ais-pre-bswk7pwrn5tvailhe5m4f4-1009661018936.asia-east1.run.app';

export const APP_AUTH_SCHEME = 'aimbook';
export const APP_AUTH_HOST = 'auth';
const HANDOFF_STATE_KEY = 'aimbook_oauth_handoff_state_v1';
const HANDOFF_TTL_MS = 10 * 60 * 1000;
const STATE_PATTERN = /^[a-f0-9]{32}$/;

interface StoredHandoffState {
  state: string;
  createdAt: number;
}

export function isValidHandoffState(value: string | null | undefined): value is string {
  return typeof value === 'string' && STATE_PATTERN.test(value);
}

function getWebAppOrigin(): string {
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

function createHandoffState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function saveHandoffState(state: string): void {
  const payload: StoredHandoffState = { state, createdAt: Date.now() };
  try {
    localStorage.setItem(HANDOFF_STATE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearHandoffState(): void {
  try {
    localStorage.removeItem(HANDOFF_STATE_KEY);
  } catch {
    // Ignore
  }
}

function readAndConsumeHandoffState(incomingState: string): boolean {
  try {
    const raw = localStorage.getItem(HANDOFF_STATE_KEY);
    // Always clear immediately so each handoff nonce is strictly single-use
    localStorage.removeItem(HANDOFF_STATE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredHandoffState>;
    if (!parsed || typeof parsed.state !== 'string' || typeof parsed.createdAt !== 'number') {
      return false;
    }
    if (Date.now() - parsed.createdAt > HANDOFF_TTL_MS) {
      return false;
    }
    return isValidHandoffState(incomingState) && parsed.state === incomingState;
  } catch {
    clearHandoffState();
    return false;
  }
}

export function buildAppAuthDeepLink(params: {
  state: string;
  idToken?: string | null;
  accessToken?: string | null;
  error?: string | null;
}): string {
  if (!isValidHandoffState(params.state)) {
    throw new Error('Invalid login session state.');
  }
  const hash = new URLSearchParams();
  hash.set('state', params.state);
  if (params.error) {
    hash.set('error', params.error.slice(0, 120));
  } else {
    if (params.idToken) hash.set('idToken', params.idToken);
    if (params.accessToken) hash.set('accessToken', params.accessToken);
  }
  return `${APP_AUTH_SCHEME}://${APP_AUTH_HOST}#${hash.toString()}`;
}

export function isAppAuthCallbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === `${APP_AUTH_SCHEME}:` &&
      parsed.hostname.toLowerCase() === APP_AUTH_HOST
    );
  } catch {
    return rawUrl.toLowerCase().startsWith(`${APP_AUTH_SCHEME}://${APP_AUTH_HOST}`);
  }
}

/**
 * Completes a browser-to-app Google login handoff from `aimbook://auth#...`.
 * Validates the one-time state nonce and hands the Google credential to Firebase Auth.
 */
export async function completeAppAuthCallback(
  rawUrl: string,
): Promise<{ status: 'signed_in' | 'cancelled' | 'ignored'; credential?: UserCredential }> {
  if (!isAppAuthCallbackUrl(rawUrl)) {
    return { status: 'ignored' };
  }

  let hashString = '';
  let queryString = '';
  const hashIdx = rawUrl.indexOf('#');
  const queryIdx = rawUrl.indexOf('?');
  if (hashIdx >= 0) {
    hashString = rawUrl.slice(hashIdx + 1);
  } else if (queryIdx >= 0) {
    queryString = rawUrl.slice(queryIdx + 1);
  }
  const params = new URLSearchParams(hashString || queryString);
  const state = params.get('state') || '';
  const error = params.get('error');
  const idToken = params.get('idToken');
  const accessToken = params.get('accessToken');

  if (!readAndConsumeHandoffState(state)) {
    throw new Error('This login link expired or did not start from this app. Please tap Sign in with Google again.');
  }

  try {
    await Browser.close();
  } catch {
    // Ignore if browser tab already closed
  }

  if (error) {
    return { status: 'cancelled' };
  }
  if (!idToken && !accessToken) {
    throw new Error('Google login did not return a sign-in token. Please try again.');
  }

  const credential = GoogleAuthProvider.credential(idToken || null, accessToken || undefined);
  const result = await signInWithCredential(auth, credential);
  return { status: 'signed_in', credential: result };
}

/**
 * Launches the published Aimbook website in the phone's browser to perform Google login
 * without needing SHA-1 fingerprints, keystores, or google-services.json.
 */
export async function openAppWebLogin(): Promise<void> {
  const state = createHandoffState();
  saveHandoffState(state);
  const origin = getWebAppOrigin();
  const loginUrl = `${origin}/?appLogin=1&state=${encodeURIComponent(state)}`;
  await Browser.open({ url: loginUrl });
}

/**
 * Signs in with Google across both Web/PWA and Android APK:
 * - Web/PWA: uses standard Firebase signInWithPopup.
 * - Android APK: opens the published website in the browser and returns via `aimbook://auth`.
 */
export async function signInWithGoogleSmart(): Promise<'popup_done' | 'browser_opened'> {
  if (Capacitor.isNativePlatform()) {
    await openAppWebLogin();
    return 'browser_opened';
  }
  await signInWithPopup(auth, googleProvider);
  return 'popup_done';
}

/**
 * Subscribes to native deep-link login callbacks (both warm resume and cold start).
 */
export function listenForAppAuthCallbacks(handlers: {
  onSuccess: () => void;
  onCancelled: () => void;
  onError: (message: string) => void;
}): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};

  let active = true;
  let lastHandledUrl = '';

  const processUrl = async (url: string | undefined) => {
    if (!active || !url || !isAppAuthCallbackUrl(url)) return;
    if (url === lastHandledUrl) return;
    lastHandledUrl = url;
    try {
      const outcome = await completeAppAuthCallback(url);
      if (!active) return;
      if (outcome.status === 'signed_in') {
        handlers.onSuccess();
      } else if (outcome.status === 'cancelled') {
        handlers.onCancelled();
      }
    } catch (err) {
      if (!active) return;
      handlers.onError(err instanceof Error ? err.message : 'Could not finish sign-in.');
    }
  };

  void App.getLaunchUrl()
    .then((launch) => processUrl(launch?.url))
    .catch(() => {});

  const listenerPromise = App.addListener('appUrlOpen', (event) => {
    void processUrl(event.url);
  });

  return () => {
    active = false;
    void listenerPromise.then((handle) => handle.remove()).catch(() => {});
  };
}

/**
 * Signs out cleanly from Firebase Auth and clears any pending login state.
 */
export async function signOutSmart(): Promise<void> {
  clearHandoffState();
  await fbSignOut(auth);
}

/**
 * Resizes and compresses a selected image file into a crisp 160x160 JPEG data URL
 * small enough for instant loading and Firestore storage (well under 150 KB).
 */
async function compressImageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare image canvas.');

  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
  bitmap.close();

  let dataUrl = canvas.toDataURL('image/jpeg', 0.8);
  if (dataUrl.length > 120000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.62);
  }
  if (dataUrl.length > 145000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.45);
  }
  if (dataUrl.length > 148000) {
    throw new Error('Could not compress this image enough. Please try a smaller photo.');
  }
  return dataUrl;
}

/**
 * Compresses and saves the user's profile picture directly into Firestore (`avatars/{uid}`).
 * Works immediately on Web, PWA, and Android APK with no Firebase Storage setup required.
 */
export async function uploadProfileAvatar(uid: string, file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Please choose an image smaller than 10 MB.');
  }
  const dataUrl = await compressImageToDataUrl(file);
  const version = String(Date.now());
  try {
    await setDoc(doc(db, 'avatars', uid), {
      dataUrl,
      updatedAt: serverTimestamp(),
    });
    primeDbAvatarCache(uid, version, dataUrl);
    return `${DB_AVATAR_PREFIX}${uid}?v=${version}`;
  } catch (err) {
    console.error('Avatar save error:', err);
    throw new Error('Could not save your photo right now. Please check your internet connection and try again.');
  }
}
