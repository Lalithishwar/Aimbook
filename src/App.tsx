import { useEffect, useState } from 'react';
import {
  BarChart3,
  BellRing,
  BookOpen,
  ClipboardList,
  Home as HomeIcon,
  Settings as SettingsIcon,
  Shield,
  X,
} from 'lucide-react';
import { AimbookLogo } from './components/AimbookLogo';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { AvatarImage } from './components/AvatarImage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineBanner } from './components/PWAInstallButton';
import { AimbookProvider, useAimbook } from './context/AimbookContext';
import { getCurrentNotificationPermission } from './firebase/notifications';
import { Capacitor } from '@capacitor/core';
import { Admin } from './pages/Admin';
import { AppAuthBridge } from './pages/AppAuthBridge';
import { Compare } from './pages/Compare';
import { ExamRunner } from './pages/ExamRunner';
import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { Mocks } from './pages/Mocks';
import { RoomSetup } from './pages/RoomSetup';
import { Settings } from './pages/Settings';
import { Tests } from './pages/Tests';
import type { NavTab } from './types';

function TopAlertBanner() {
  const { topAlert, dismissTopAlert } = useAimbook();
  if (!topAlert) return null;
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed top-4 inset-x-0 z-50 px-4 flex justify-center pointer-events-none"
    >
      <div className="pointer-events-auto animate-top-alert w-full max-w-md bg-slate-900 text-white border border-slate-700 rounded-xl shadow-xl px-4 py-3.5 flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-[#1D4ED8] flex items-center justify-center shrink-0 mt-0.5">
          <BellRing className="w-4 h-4 text-white" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-blue-300">{topAlert.title}</p>
          <p className="text-sm text-white leading-snug mt-0.5">{topAlert.message}</p>
        </div>
        <button
          type="button"
          aria-label="Dismiss reminder alert"
          onClick={dismissTopAlert}
          className="text-slate-400 hover:text-white cursor-pointer p-1 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function NotificationPermissionBanner() {
  const { pushToast, registerDevicePush } = useAimbook();
  const [dismissed, setDismissed] = useState(false);
  const [permission, setPermission] = useState<string>('checking');

  useEffect(() => {
    let active = true;
    void getCurrentNotificationPermission().then((p) => {
      if (active) setPermission(p);
    });
    return () => {
      active = false;
    };
  }, []);

  if (dismissed || permission !== 'default') return null;

  const handleEnable = async () => {
    const res = await registerDevicePush();
    setPermission(res.permission);
    if (res.permission === 'granted') {
      pushToast(
        res.mode === 'native' && !res.nativeReady
          ? 'Alerts allowed. Rebuild APK with GOOGLE_SERVICES_JSON for closed-app push.'
          : 'Notifications enabled! You will get alerts when reminded.',
        'success',
      );
    } else if (res.permission === 'denied') {
      pushToast('Notifications blocked in phone settings.', 'warning');
    }
  };

  return (
    <div className="bg-blue-50 border-b border-blue-200 px-4 sm:px-6 py-2.5">
      <div className="max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-blue-950 flex items-center gap-2">
          <BellRing className="w-4 h-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />
          Turn on notifications so you get instant alerts and sound when a Squad friend reminds you.
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleEnable()}
            className="px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
          >
            Allow Notifications
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="px-2 py-1.5 text-xs text-blue-800 hover:text-blue-950 cursor-pointer"
          >
            Later
          </button>
        </div>
      </div>
    </div>
  );
}

function ToastStack() {
  const { toasts, dismissToast } = useAimbook();
  if (toasts.length === 0) return null;
  return (
    <div
      className="fixed bottom-20 md:bottom-6 right-4 z-50 space-y-2 w-80 max-w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`animate-fade-in flex items-start justify-between gap-3 px-4 py-3 rounded-xl border text-xs shadow-sm ${
            t.tone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : t.tone === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : t.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <span className="leading-snug">{t.message}</span>
          <button
            type="button"
            aria-label="Close message"
            onClick={() => dismissToast(t.id)}
            className="text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function AimbookShell() {
  const { authReady, user, room, activeTest, activeResumeState, platformSettings } = useAimbook();
  const [tab, setTab] = useState<NavTab>('home');
  const [tabHistory, setTabHistory] = useState<NavTab[]>([]);
  const [guestAdminOpen, setGuestAdminOpen] = useState(false);

  const handleNavigate = (next: NavTab) => {
    if (next === tab) return;
    setTabHistory((prev) => [...prev.slice(-8), tab]);
    setTab(next);
  };

  const handleBack = () => {
    setTabHistory((prev) => {
      if (prev.length === 0) {
        setTab('home');
        return [];
      }
      const next = prev[prev.length - 1];
      setTab(next);
      return prev.slice(0, -1);
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center gap-3">
        <AimbookLogo size={36} showText={false} />
        <p className="text-sm text-slate-500">Loading Aimbook...</p>
      </div>
    );
  }

  if (guestAdminOpen && !user) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] px-6 py-10">
        <div className="max-w-[1200px] mx-auto">
          <Admin onBack={() => setGuestAdminOpen(false)} />
        </div>
        <TopAlertBanner />
        <ToastStack />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <Login onOpenAdmin={() => setGuestAdminOpen(true)} />
        <TopAlertBanner />
        <ToastStack />
      </>
    );
  }

  if (!room && tab !== 'admin') {
    return (
      <>
        <RoomSetup />
        <TopAlertBanner />
        <ToastStack />
      </>
    );
  }

  if (activeTest) {
    return (
      <>
        <ExamRunner
          paper={activeTest}
          resumeState={activeResumeState}
          onSubmitted={() => handleNavigate('compare')}
        />
        <TopAlertBanner />
        <ToastStack />
      </>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: typeof HomeIcon }> = [
    { id: 'home', label: 'Home', icon: HomeIcon },
    { id: 'mocks', label: 'Mocks', icon: ClipboardList },
    { id: 'tests', label: 'Tests', icon: BookOpen },
    { id: 'compare', label: 'Results', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col pb-20 md:pb-8">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AimbookLogo size={28} />
          </button>

          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-6">
            {navItems.map(({ id, label }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleNavigate(id)}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-slate-900 border-[#1D4ED8]'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'admin'
                  ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Shield className="w-3.5 h-3.5" aria-hidden="true" />
              Admin
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              title={`${user.name} — Edit Profile`}
              aria-label="Open profile and settings"
              className={`inline-flex items-center justify-center p-0.5 leading-none rounded-full border-2 transition-colors cursor-pointer shrink-0 ${
                tab === 'settings' ? 'border-[#1D4ED8]' : 'border-slate-200 hover:border-slate-400'
              }`}
            >
              <AvatarImage
                src={user.photoURL}
                name={user.name}
                className="w-8 h-8 sm:w-9 sm:h-9"
                textClassName="text-[11px]"
              />
            </button>
          </div>
        </div>
      </header>

      <NotificationPermissionBanner />

      {platformSettings.maintenanceBanner && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 text-center text-xs text-amber-900">
          {platformSettings.maintenanceBanner}
        </div>
      )}

      <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-6 sm:py-8 animate-fade-in">
        {tab === 'home' && <Home onNavigate={handleNavigate} />}
        {tab === 'mocks' && <Mocks onNavigate={handleNavigate} onBack={handleBack} />}
        {tab === 'tests' && <Tests onNavigate={handleNavigate} onBack={handleBack} />}
        {tab === 'compare' && <Compare onBack={handleBack} />}
        {tab === 'settings' && <Settings onNavigate={handleNavigate} onBack={handleBack} />}
        {tab === 'admin' && <Admin onBack={tabHistory.length > 0 ? handleBack : () => handleNavigate('home')} />}
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 h-14 grid grid-cols-5"
      >
        {navItems.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavigate(id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#1D4ED8]' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <TopAlertBanner />
      <AppUpdateBanner />
      <ToastStack />
      <OfflineBanner />
    </div>
  );
}

export default function App() {
  if (typeof window !== 'undefined' && !Capacitor.isNativePlatform()) {
    const params = new URLSearchParams(window.location.search);
    if (params.get('appLogin') === '1') {
      return (
        <ErrorBoundary>
          <AppAuthBridge stateParam={params.get('state')} />
        </ErrorBoundary>
      );
    }
  }
  return (
    <ErrorBoundary>
      <AimbookProvider>
        <AimbookShell />
      </AimbookProvider>
    </ErrorBoundary>
  );
}
