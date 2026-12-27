import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut as fbSignOut,
  type UserCredential,
} from 'firebase/auth';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { auth, googleProvider } from './config';

/**
 * Signs in with Google across both Web/PWA and native Android APK.
 * - Web/PWA: uses standard Firebase signInWithPopup.
 * - Native Android APK: uses @capacitor-firebase/authentication to get a native Google ID token
 *   and hands it to Firebase JS Auth via signInWithCredential so Firestore rules work identically.
 */
export async function signInWithGoogleSmart(): Promise<UserCredential> {
  if (Capacitor.isNativePlatform()) {
    const result = await FirebaseAuthentication.signInWithGoogle();
    const idToken = result.credential?.idToken;
    if (!idToken) {
      throw new Error(
        'Native Google Sign-In did not return an ID token. Make sure google-services.json and your SHA-1 fingerprint are configured in Firebase Console.',
      );
    }
    const credential = GoogleAuthProvider.credential(idToken);
    return signInWithCredential(auth, credential);
  }
  return signInWithPopup(auth, googleProvider);
}

/**
 * Signs out cleanly on both native Android and Firebase JS Auth layers.
 */
export async function signOutSmart(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await FirebaseAuthentication.signOut();
    } catch {
      // Ignore if native layer had no active session
    }
  }
  await fbSignOut(auth);
}

/**
 * Resizes and compresses a selected image file into a crisp 256x256 JPEG Blob.
 */
async function compressImageToAvatarBlob(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const size = 256;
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

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not compress image.'));
      },
      'image/jpeg',
      0.85,
    );
  });
}

/**
 * Uploads a resized avatar image to Firebase Storage and returns its HTTPS download URL.
 * Throws a clear message if Firebase Storage isn't enabled yet in Firebase Console.
 */
export async function uploadProfileAvatar(uid: string, file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Please choose an image smaller than 10 MB.');
  }
  const blob = await compressImageToAvatarBlob(file);
  const storage = getStorage(auth.app);
  const avatarRef = ref(storage, `avatars/${uid}/profile.jpg`);
  try {
    await uploadBytes(avatarRef, blob, { contentType: 'image/jpeg' });
    const url = await getDownloadURL(avatarRef);
    return url;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code.includes('storage/unauthorized') || code.includes('storage/unknown') || code.includes('storage/bucket-not-found')) {
      throw new Error(
        'Enable Firebase Storage in your Firebase Console to upload custom photos, or pick a built-in avatar / paste an image link.',
      );
    }
    throw new Error('Could not upload photo right now. You can pick a built-in avatar or paste an image link instead.');
  }
}
