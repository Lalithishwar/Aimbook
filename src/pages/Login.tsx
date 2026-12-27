import { useRef, useState } from 'react';
import { Loader2, Shield } from 'lucide-react';
import heroStudyImg from '../assets/images/aimbook_hero_study_1798307993772.jpg';
import { AimbookLogo } from '../components/AimbookLogo';
import { useAimbook } from '../context/AimbookContext';

interface LoginProps {
  onOpenAdmin: () => void;
}

export function Login({ onOpenAdmin }: LoginProps) {
  const { signInWithGoogle, cancelBrowserAuth, browserAuthPending, authError } = useAimbook();
  const [signingIn, setSigningIn] = useState(false);
  const signingInRef = useRef(false);

  const handleGoogleSignIn = async () => {
    if (signingInRef.current) return;
    signingInRef.current = true;
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      signingInRef.current = false;
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#E9EFF7] flex flex-col">
      {/* Crisp High-Contrast Top Header */}
      <header className="w-full bg-white/95 backdrop-blur border-b border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="w-full max-w-[1200px] mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-8">
          <AimbookLogo size={32} />
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-700">
            <span className="whitespace-nowrap shrink-0">AFCAT</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="whitespace-nowrap shrink-0">CDS</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="whitespace-nowrap shrink-0">120 Full Mocks</span>
          </nav>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200/80 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5 text-slate-700" aria-hidden="true" />
            Admin
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1200px] mx-auto px-5 sm:px-6 py-8 sm:py-12 lg:py-16 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Column: High-Contrast Brand & Sign-In Card */}
          <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-7 sm:p-9 shadow-[0_10px_30px_-16px_rgba(15,23,42,0.18)] flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-md bg-[#0F172A] text-white text-[11px] font-semibold tracking-wide">
              AFCAT &amp; CDS Study Room
            </div>

            <h1 className="mt-5 text-3xl sm:text-4xl lg:text-[2.6rem] font-extrabold leading-[1.1] tracking-tight text-slate-950">
              One sharp app for AFCAT and CDS.
            </h1>

            <p className="mt-4 text-[15px] text-slate-700 leading-relaxed max-w-[44ch]">
              Study together in a shared Squad room. Practice 120 full mocks, create AI tests from
              PYQs, track daily targets, and compare scores the moment you submit.
            </p>

            <div className="mt-7 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-xl shadow-[0_6px_16px_-4px_rgba(29,78,216,0.45)] hover:bg-[#1E40AF] disabled:opacity-70 transition-all cursor-pointer whitespace-nowrap"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                )}
                {signingIn
                  ? 'Signing in...'
                  : browserAuthPending
                    ? 'Open browser again'
                    : 'Sign in with Google'}
              </button>

              {browserAuthPending && (
                <button
                  type="button"
                  onClick={cancelBrowserAuth}
                  className="inline-flex items-center justify-center px-5 py-3 text-sm font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-xl hover:bg-slate-200/80 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              )}
            </div>

            {browserAuthPending && (
              <p className="mt-4 text-xs text-blue-950 bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5 leading-relaxed">
                Complete Google sign-in in your browser — you’ll be brought right back into Aimbook automatically.
              </p>
            )}

            {authError && (
              <p role="alert" className="mt-4 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}

            <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-3 gap-3 text-sm">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <p className="font-mono tabular-nums text-base font-bold text-slate-950">120</p>
                <p className="text-[11px] font-medium text-slate-600 mt-0.5">Full mocks</p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <p className="font-mono tabular-nums text-base font-bold text-slate-950 whitespace-nowrap">EN/HI</p>
                <p className="text-[11px] font-medium text-slate-600 mt-0.5">CDS Hindi</p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <p className="font-mono tabular-nums text-base font-bold text-slate-950">AI</p>
                <p className="text-[11px] font-medium text-slate-600 mt-0.5">PYQ tests</p>
              </div>
            </div>
          </div>

          {/* Right Column: Bundled Hero Photograph with Deep Navy Grounding */}
          <div className="lg:col-span-7">
            <div className="relative h-[300px] sm:h-[400px] lg:h-full min-h-[300px] lg:min-h-[460px] rounded-2xl overflow-hidden border border-slate-300 bg-[#0F172A] shadow-[0_14px_34px_-16px_rgba(15,23,42,0.38)]">
              <img
                src={heroStudyImg}
                alt="Sunlit study desk overlooking clear sky with open notebook and brass aviation ruler"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B1220]/90 via-[#0B1220]/30 to-[#0B1220]/10 flex flex-col justify-between p-5 sm:p-8">
                <div className="inline-flex items-center gap-2 self-start bg-[#0F172A]/85 backdrop-blur border border-white/15 rounded-xl px-3.5 py-2 shadow-sm">
                  <AimbookLogo size={24} showText={false} />
                  <span className="text-xs font-semibold text-white tracking-wide">
                    Aimbook · Written Prep
                  </span>
                </div>

                <div className="text-white max-w-lg">
                  <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                    Shared Squad Sync
                  </p>
                  <p className="mt-2 text-lg sm:text-xl font-bold leading-snug">
                    Always saved to your Google account. Open Aimbook on your phone or laptop and pick up right where you left off.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
