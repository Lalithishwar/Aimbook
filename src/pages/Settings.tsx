import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Download,
  LogOut,
  RefreshCw,
  Shield,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import { fetchAvailableAppUpdate, openApkDownloadUrl } from '../components/AppUpdateBanner';
import { HardExitModal } from '../components/HardExitModal';
import { ProfileEditor } from '../components/ProfileEditor';
import { APP_VERSION, APP_VERSION_CODE, pickBestAppUpdate } from '../config/appVersion';
import { useAimbook } from '../context/AimbookContext';
import { fetchPushServerStatus } from '../firebase/notifications';
import type { AppUpdateInfo, NavTab } from '../types';

interface SettingsProps {
  onNavigate: (tab: NavTab) => void;
  onBack?: () => void;
}

export function Settings({ onNavigate, onBack }: SettingsProps) {
  const {
    user,
    room,
    platformSettings,
    updateNotifPrefs,
    registerDevicePush,
    leaveRoomPermanently,
    signOut,
    triggerTopAlert,
    pushToast,
  } = useAimbook();

  const [showHardExit, setShowHardExit] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [pushServerReady, setPushServerReady] = useState<boolean | null>(null);
  const [enablingPush, setEnablingPush] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [hasCheckedUpdate, setHasCheckedUpdate] = useState(false);
  const [foundUpdate, setFoundUpdate] = useState<AppUpdateInfo | null>(null);
  const [copiedUpdateUrl, setCopiedUpdateUrl] = useState(false);

  useEffect(() => {
    void fetchPushServerStatus().then(setPushServerReady);
  }, []);

  useEffect(() => {
    const live = pickBestAppUpdate([platformSettings.appUpdate], APP_VERSION_CODE);
    if (live) {
      setFoundUpdate(live);
    }
  }, [platformSettings.appUpdate]);

  const handleCheckUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const info = await fetchAvailableAppUpdate(platformSettings.appUpdate);
      setFoundUpdate(info);
      setHasCheckedUpdate(true);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleCopyUpdateLink = () => {
    if (!foundUpdate) return;
    navigator.clipboard
      ?.writeText(foundUpdate.apkDownloadUrl)
      .then(() => {
        setCopiedUpdateUrl(true);
        pushToast('Update link copied.', 'success');
        window.setTimeout(() => setCopiedUpdateUrl(false), 2000);
      })
      .catch(() => {});
  };

  if (!user || !room) return null;

  const handleEnablePush = async () => {
    if (enablingPush) return;
    setEnablingPush(true);
    try {
      const res = await registerDevicePush();
      if (res.permission === 'granted') {
        if (res.mode === 'native') {
          setPushStatus(
            res.nativeReady
              ? 'Lock-screen alerts turned on for this Android phone.'
              : 'Notification permission allowed. Closed-app alerts require the latest updated app.',
          );
        } else if (res.token) {
          setPushStatus('Lock-screen alerts turned on for this device.');
        } else {
          setPushStatus('In-app alerts turned on.');
        }
        pushToast('Notifications turned on.', 'success');
      } else if (res.permission === 'denied') {
        setPushStatus('Notifications are blocked. Allow notifications for Aimbook in phone Settings.');
      } else {
        setPushStatus('Push notifications are not available on this device.');
      }
    } finally {
      setEnablingPush(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <section className="pb-5 border-b border-slate-200">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back
          </button>
        )}
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your profile, room, app updates, alerts, and account.
        </p>
      </section>

      {/* Profile */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Profile</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Update your name and photo. Your Squad sees these updates right away.
          </p>
        </div>
        <ProfileEditor />
      </section>

      {/* Account & Room Info */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Room &amp; Account</h2>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
          <div>
            <p className="text-sm font-medium text-slate-900">{user.name}</p>
            <p className="text-xs text-slate-500 mt-0.5">{user.email}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Shield className="w-3.5 h-3.5" aria-hidden="true" />
              Admin
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-900">{room.name}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Invite code: <span className="font-mono font-semibold text-slate-800">{room.inviteCode}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(room.inviteCode).catch(() => {});
              pushToast(`Copied ${room.inviteCode}`, 'success');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            Copy Code
          </button>
        </div>
      </section>

      {/* App Updates */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
              <RefreshCw className={`w-5 h-5 text-[#1D4ED8] ${checkingUpdate ? 'animate-spin' : ''}`} aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">App Updates</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Current version: <span className="font-mono font-semibold text-slate-800">v{APP_VERSION}</span> (Build {APP_VERSION_CODE})
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => void handleCheckUpdate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} aria-hidden="true" />
            {checkingUpdate ? 'Checking...' : 'Check for Updates'}
          </button>
        </div>

        {foundUpdate ? (
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-blue-950">
                  Update available · v{foundUpdate.latestVersion} (Build {foundUpdate.latestVersionCode})
                </p>
                <p className="text-xs text-blue-900/80 mt-0.5">
                  Installs directly over your current app — your login, rooms, and results stay safe.
                </p>
              </div>
              {foundUpdate.forceUpdate && (
                <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-blue-600 text-white shrink-0">
                  Recommended
                </span>
              )}
            </div>
            {foundUpdate.releaseNotes && (
              <p className="text-xs text-slate-800 bg-white border border-blue-100 rounded-lg px-3 py-2 leading-relaxed">
                {foundUpdate.releaseNotes}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => void openApkDownloadUrl(foundUpdate.apkDownloadUrl)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Update Now
              </button>
              <button
                type="button"
                onClick={handleCopyUpdateLink}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                {copiedUpdateUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Link
                  </>
                )}
              </button>
            </div>
          </div>
        ) : hasCheckedUpdate ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 flex items-center gap-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>
              <strong>You’re up to date.</strong> Aimbook v{APP_VERSION} is the latest version available.
            </span>
          </div>
        ) : (
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5">
            Tap <strong>Check for Updates</strong> anytime to grab the latest release. Updates install directly over your current app without losing any data.
          </p>
        )}
      </section>

      {/* Notifications */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Alerts &amp; Sound</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Receive lock-screen reminders even when Aimbook is closed, plus a 1-second sound inside the app.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                triggerTopAlert(
                  'Test Reminder',
                  'Sound and top alert are working on this device.',
                  true,
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
              Test Sound
            </button>
            <button
              type="button"
              disabled={enablingPush}
              onClick={() => void handleEnablePush()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              {enablingPush ? 'Checking...' : 'Turn on Alerts'}
            </button>
          </div>
        </div>
        {pushStatus && <p className="text-xs text-slate-700 font-medium">{pushStatus}</p>}
        {pushServerReady === false && (
          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            Closed-app reminders are powered automatically by Firebase Cloud Functions.
          </p>
        )}

        <div className="divide-y divide-slate-100">
          {(
            [
              ['nudge', 'Reminders', 'When a friend sends you a reminder.'],
              ['completion', 'Finished Tests', 'When a friend finishes a test or task.'],
              ['taskProposal', 'New Tasks', 'When a friend adds a new daily task.'],
            ] as const
          ).map(([key, label, desc]) => (
            <label key={key} className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900">{label}</p>
                <p className="text-xs text-slate-500 mt-0.5">{desc}</p>
              </div>
              <input
                type="checkbox"
                checked={user.notifPrefs[key]}
                onChange={(e) => void updateNotifPrefs({ [key]: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-[#1D4ED8] cursor-pointer"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Leave Room */}
      <section className="bg-white border border-rose-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-rose-700">
          <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          <h2 className="text-base font-semibold">Leave Room</h2>
        </div>
        <p className="text-sm text-slate-600">
          To prevent leaving by mistake, leaving requires a short 3-step check: a 10-second wait,
          typing <span className="font-mono text-slate-900">EXIT-SQUAD-ROOM</span>, and holding a button
          for 5 seconds.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowHardExit(true)}
            className="px-4 py-2 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-300 rounded-lg hover:bg-rose-100 transition-colors cursor-pointer"
          >
            Leave Room
          </button>
        </div>
      </section>

      <HardExitModal
        open={showHardExit}
        roomName={room.name}
        onClose={() => setShowHardExit(false)}
        onConfirmExit={leaveRoomPermanently}
      />
    </div>
  );
}
