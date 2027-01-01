import { useEffect, useState } from 'react';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { doc, getDoc } from 'firebase/firestore';
import { Check, Copy, Download, X } from 'lucide-react';
import {
  APP_VERSION,
  APP_VERSION_CODE,
  isSafeHttpsUrl,
  pickBestAppUpdate,
} from '../config/appVersion';
import { useAimbook } from '../context/AimbookContext';
import { auth, db } from '../firebase/config';
import type { AppUpdateInfo } from '../types';
import { apiUrl } from '../utils/apiBase';

const DISMISSED_VERSION_KEY = 'aimbook_dismissed_update_code_v1';

export async function fetchAvailableAppUpdate(
  liveConfigUpdate?: Partial<AppUpdateInfo> | null,
): Promise<AppUpdateInfo | null> {
  const candidates: Array<Partial<AppUpdateInfo> | null | undefined> = [liveConfigUpdate];

  const [firestoreResult, apiResult] = await Promise.allSettled([
    auth.currentUser
      ? getDoc(doc(db, 'platformConfig', 'global')).then((snap) => {
          if (!snap.exists()) return null;
          const d = snap.data();
          return d.appUpdate && typeof d.appUpdate === 'object'
            ? (d.appUpdate as Partial<AppUpdateInfo>)
            : null;
        })
      : Promise.resolve(null),
    fetch(apiUrl('/api/app/version'), { cache: 'no-store' }).then(async (res) => {
      if (!res.ok) return null;
      return (await res.json()) as Partial<AppUpdateInfo>;
    }),
  ]);

  if (firestoreResult.status === 'fulfilled') candidates.push(firestoreResult.value);
  if (apiResult.status === 'fulfilled') candidates.push(apiResult.value);

  return pickBestAppUpdate(candidates, APP_VERSION_CODE);
}

export async function openApkDownloadUrl(url: string): Promise<void> {
  if (!isSafeHttpsUrl(url)) return;
  if (Capacitor.getPlatform() === 'android') {
    // Navigate via a plain anchor so Capacitor Android's Bridge launches
    // Intent.ACTION_VIEW in the full browser instead of an in-app Custom Tab,
    // which often stalls at 100% on .apk downloads.
    const link = document.createElement('a');
    link.href = url;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    return;
  }
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url });
  } else {
    window.location.href = url;
  }
}

export function AppUpdateBanner() {
  const { platformSettings } = useAimbook();
  const [update, setUpdate] = useState<AppUpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // Only auto-prompt inside the installed Android APK
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    const applyUpdate = (info: AppUpdateInfo | null) => {
      if (!active || !info) return;
      if (!info.forceUpdate) {
        try {
          const prev = Number(localStorage.getItem(DISMISSED_VERSION_KEY) || 0);
          if (prev >= info.latestVersionCode) return;
        } catch {
          // Ignore storage read errors
        }
      }
      setDismissed(false);
      setUpdate(info);
    };

    const liveBest = pickBestAppUpdate([platformSettings.appUpdate], APP_VERSION_CODE);
    if (liveBest) {
      applyUpdate(liveBest);
    }

    void fetchAvailableAppUpdate(platformSettings.appUpdate).then(applyUpdate);
    return () => {
      active = false;
    };
  }, [platformSettings.appUpdate]);

  if (!update || (dismissed && !update.forceUpdate)) return null;

  const handleLater = () => {
    try {
      localStorage.setItem(DISMISSED_VERSION_KEY, String(update.latestVersionCode));
    } catch {
      // Ignore storage write errors
    }
    setDismissed(true);
  };

  const handleCopyLink = () => {
    navigator.clipboard
      ?.writeText(update.apkDownloadUrl)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {});
  };

  return (
    <div
      role="dialog"
      aria-modal={update.forceUpdate ? 'true' : 'false'}
      aria-labelledby="app-update-title"
      className="fixed inset-x-0 bottom-16 md:bottom-6 z-50 px-4 flex justify-center pointer-events-none"
    >
      <div className="pointer-events-auto w-full max-w-md bg-slate-900 text-white border border-slate-700 rounded-2xl shadow-2xl p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1D4ED8] flex items-center justify-center shrink-0">
              <Download className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="app-update-title" className="text-sm font-bold tracking-tight">
                Update Available · v{update.latestVersion}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                You are on v{APP_VERSION}. Download the latest APK in your browser to install.
              </p>
            </div>
          </div>
          {!update.forceUpdate && (
            <button
              type="button"
              aria-label="Remind me later"
              onClick={handleLater}
              className="p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {update.releaseNotes && (
          <p className="mt-3 text-xs text-slate-200 bg-slate-800/80 border border-slate-700 rounded-lg px-3 py-2 leading-relaxed">
            {update.releaseNotes}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy Link
              </>
            )}
          </button>
          {!update.forceUpdate && (
            <button
              type="button"
              onClick={handleLater}
              className="px-3 py-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Later
            </button>
          )}
          <button
            type="button"
            onClick={() => void openApkDownloadUrl(update.apkDownloadUrl)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#2563EB] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Update Now
          </button>
        </div>
      </div>
    </div>
  );
}
