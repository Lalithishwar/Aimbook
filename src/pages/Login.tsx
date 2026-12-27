import { useRef, useState } from 'react';
import { Loader2, Shield } from 'lucide-react';
import { AimbookLogo } from '../components/AimbookLogo';
import { HERO_STUDY_IMAGE } from '../data/seedData';
import { useAimbook } from '../context/AimbookContext';

interface LoginProps {
  onOpenAdmin: () => void;
}

export function Login({ onOpenAdmin }: LoginProps) {
  const { signInWithGoogle, authError } = useAimbook();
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
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="w-full max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8 border-b border-slate-200/80">
        <AimbookLogo size={28} />
        <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600">
          <span className="whitespace-nowrap shrink-0">AFCAT</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="whitespace-nowrap shrink-0">CDS</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="whitespace-nowrap shrink-0">120 Full Mocks</span>
        </nav>
        <button
          type="button"
          onClick={onOpenAdmin}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Shield className="w-4 h-4 text-slate-500" aria-hidden="true" />
          Admin
        </button>
      </header>

      <main className="flex-1 w-full max-w-[1200px] mx-auto px-6 py-10 lg:py-16 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center">
            <p className="text-xs font-medium tracking-wide text-[#1D4ED8]">
              AFCAT &amp; CDS Study App
            </p>
            <h1 className="mt-3 text-4xl lg:text-[2.75rem] font-bold leading-[1.12] tracking-tight text-slate-900">
              One simple app for AFCAT and CDS.
            </h1>
            <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-[46ch]">
              Study with your Squad in a shared room. Practice 120 full mocks, create AI tests from
              PYQs, track daily tasks, and compare scores right after you submit.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex items-center justify-center gap-2.5 px-7 py-3 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-70 transition-colors cursor-pointer whitespace-nowrap"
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
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>
            </div>

            {authError && (
              <p role="alert" className="mt-4 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}

            <div className="mt-10 pt-6 border-t border-slate-200 grid grid-cols-3 gap-4 text-sm">
              <div>
                <p className="font-mono tabular-nums font-semibold text-slate-900">120</p>
                <p className="text-xs text-slate-500 mt-0.5">Full mocks</p>
              </div>
              <div>
                <p className="font-mono tabular-nums font-semibold text-slate-900">EN / HI</p>
                <p className="text-xs text-slate-500 mt-0.5">CDS Hindi mode</p>
              </div>
              <div>
                <p className="font-mono tabular-nums font-semibold text-slate-900">AI Tests</p>
                <p className="text-xs text-slate-500 mt-0.5">From PYQs &amp; notes</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[380px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              <img
                src={HERO_STUDY_IMAGE}
                alt="Calm sunlit study desk overlooking clear sky with notebook and brass aviation ruler"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/15 to-transparent flex items-end p-6 sm:p-8">
                <div className="text-white max-w-md">
                  <p className="text-xs font-medium text-blue-100">
                    Study Room
                  </p>
                  <p className="mt-1.5 text-lg font-semibold leading-snug">
                    Always saved to your account. Open the app on any phone or laptop and pick up where you left off.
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
