import { useState } from 'react';
import { ArrowLeft, Bell, Copy, LogOut, Shield, ShieldAlert, Smartphone, Volume2 } from 'lucide-react';
import { HardExitModal } from '../components/HardExitModal';
import { ProfileEditor } from '../components/ProfileEditor';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useAimbook } from '../context/AimbookContext';
import { requestNotificationPermissionAndToken } from '../firebase/notifications';
import type { NavTab } from '../types';

interface SettingsProps {
  onNavigate: (tab: NavTab) => void;
  onBack?: () => void;
}

export function Settings({ onNavigate, onBack }: SettingsProps) {
  const {
    user,
    room,
    updateNotifPrefs,
    leaveRoomPermanently,
    signOut,
    triggerTopAlert,
    pushToast,
  } = useAimbook();

  const [showHardExit, setShowHardExit] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [enablingPush, setEnablingPush] = useState(false);

  if (!user || !room) return null;

  const handleEnablePush = async () => {
    if (enablingPush) return;
    setEnablingPush(true);
    try {
      const res = await requestNotificationPermissionAndToken();
      if (res.permission === 'granted') {
        setPushStatus('Notifications turned on for this device.');
        pushToast('Notifications turned on.', 'success');
      } else if (res.permission === 'denied') {
        setPushStatus('Notifications are blocked in your browser settings.');
      } else {
        setPushStatus('Push notifications are not available in this browser.');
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
          <li>Push this project to your GitHub repository (no extra secrets or SHA-1 setup needed).</li>
          <li>Open the <span className="font-semibold">Actions</span> tab in GitHub and select the latest run.</li>
          <li>Download <span className="font-mono font-semibold text-slate-900">Aimbook-APK</span> from Artifacts and install it on your phone.</li>
          <li>Tap <span className="font-semibold">Sign in with Google</span> in the app — it opens the website in your browser and logs you right back in automatically.</li>
        </ol>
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
              Reminders play a 1-second sound and pop up at the top of your screen.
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
        {pushStatus && <p className="text-xs text-slate-600">{pushStatus}</p>}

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
