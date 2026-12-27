import { useEffect, useState } from 'react';
import { ArrowLeft, Bell, Copy, Download, LogOut, RefreshCw, Shield, ShieldAlert, Smartphone, Volume2 } from 'lucide-react';
import { fetchAvailableAppUpdate, openApkDownloadUrl } from '../components/AppUpdateBanner';
import { HardExitModal } from '../components/HardExitModal';
import { ProfileEditor } from '../components/ProfileEditor';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { APP_VERSION, APP_VERSION_CODE } from '../config/appVersion';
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
  const [foundUpdate, setFoundUpdate] = useState<AppUpdateInfo | null>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  useEffect(() => {
    void fetchPushServerStatus().then(setPushServerReady);
  }, []);

  const handleCheckUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    setUpdateMsg(null);
    try {
      const info = await fetchAvailableAppUpdate();
      if (info) {
        setFoundUpdate(info);
        setUpdateMsg(`New version v${info.latestVersion} is ready to download.`);
      } else {
        setFoundUpdate(null);
        setUpdateMsg(`You are on the latest version (v${APP_VERSION}).`);
      }
    } finally {
      setCheckingUpdate(false);
    }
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
              : 'Notification permission allowed. To wake this phone when closed, add GOOGLE_SERVICES_JSON in GitHub Secrets and rebuild the APK.',
          );
        } else if (res.token) {
          setPushStatus('Lock-screen alerts turned on for this device.');
        } else {
          setPushStatus('In-app alerts turned on. Add your VAPID key to enable closed-app web alerts.');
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
          Manage your room, alerts, Android app download, and account.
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

      {/* Android App (APK) via GitHub Actions */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-slate-900">
          <Smartphone className="w-5 h-5 text-[#1D4ED8]" aria-hidden="true" />
          <h2 className="text-base font-semibold">Android App (APK)</h2>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          This repo includes an automatic GitHub Actions workflow (<span className="font-mono text-slate-800">.github/workflows/build-apk.yml</span>) that builds the Android APK every time you push to GitHub.
        </p>
        <ol className="text-xs text-slate-700 space-y-1.5 list-decimal list-inside pt-1">
          <li>Push this project to your GitHub repository (no SHA-1 setup needed).</li>
          <li>For closed-app lock-screen reminders on Android, add your Firebase <span className="font-mono">google-services.json</span> as a GitHub Secret named <span className="font-mono">GOOGLE_SERVICES_JSON</span>.</li>
          <li>Open the <span className="font-semibold">Actions</span> tab in GitHub and download <span className="font-mono font-semibold text-slate-900">Aimbook-APK</span> from Artifacts.</li>
          <li>Tap <span className="font-semibold">Sign in with Google</span> in the app — it opens the website in your browser and logs you right back in automatically.</li>
        </ol>
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-800">
              Installed version: <span className="font-mono">v{APP_VERSION}</span> (Build {APP_VERSION_CODE})
            </p>
            {updateMsg && <p className="text-xs text-slate-600 mt-0.5">{updateMsg}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {foundUpdate && (
              <button
                type="button"
                onClick={() => void openApkDownloadUrl(foundUpdate.apkDownloadUrl)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Update to v{foundUpdate.latestVersion}
              </button>
            )}
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={() => void handleCheckUpdate()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} aria-hidden="true" />
              {checkingUpdate ? 'Checking...' : 'Check for Updates'}
            </button>
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-xs text-slate-500">Or install straight from your browser right now:</p>
          <PWAInstallButton />
        </div>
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
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Closed-app push alerts need <span className="font-mono">FIREBASE_SERVICE_ACCOUNT_JSON</span> added in server Secrets (and <span className="font-mono">GOOGLE_SERVICES_JSON</span> in GitHub Secrets for the Android APK).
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
