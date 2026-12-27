import { useEffect, useState } from 'react';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Check, Copy, Download, X } from 'lucide-react';
import { APP_VERSION, APP_VERSION_CODE, isSafeHttpsUrl } from '../config/appVersion';
import type { AppUpdateInfo } from '../types';
import { apiUrl } from '../utils/apiBase';

const DISMISSED_VERSION_KEY = 'aimbook_dismissed_update_code_v1';

export async function fetchAvailableAppUpdate(): Promise<AppUpdateInfo | null> {
  try {
    const res = await fetch(apiUrl('/api/app/version'), { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<AppUpdateInfo>;
    const code = Number(data.latestVersionCode || 0);
    const url = typeof data.apkDownloadUrl === 'string' ? data.apkDownloadUrl.trim() : '';
    if (!Number.isFinite(code) || code <= APP_VERSION_CODE) return null;
    if (!isSafeHttpsUrl(url)) return null;
    return {
      latestVersion: (data.latestVersion || `${code}.0`).trim(),
      latestVersionCode: Math.round(code),
      apkDownloadUrl: url,
      releaseNotes: (data.releaseNotes || '').trim(),
      forceUpdate: Boolean(data.forceUpdate),
      updatedAt: data.updatedAt,
    };
  } catch {
    return null;
  }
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
  const [update, setUpdate] = useState<AppUpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // Only auto-prompt inside the installed Android APK
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    void fetchAvailableAppUpdate().then((info) => {
      if (!active || !info) return;
      if (!info.forceUpdate) {
        try {
          const prev = Number(localStorage.getItem(DISMISSED_VERSION_KEY) || 0);
          if (prev >= info.latestVersionCode) return;
        } catch {
          // Ignore storage read errors
        }
      }
      setUpdate(info);
    });
    return () => {
      active = false;
    };
  }, []);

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
