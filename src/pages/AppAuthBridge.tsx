import { useEffect, useRef, useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { CheckCircle2, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import heroStudyImg from '../assets/images/aimbook_hero_study_1798307993772.jpg';
import { AimbookLogo } from '../components/AimbookLogo';
import { auth, googleProvider } from '../firebase/config';
import { buildAppAuthDeepLink, isValidHandoffState } from '../firebase/authHelper';

interface AppAuthBridgeProps {
  stateParam: string | null;
}

/**
 * Shown on the published website when opened from the Aimbook Android APK
 * (`/?appLogin=1&state=...`). Completes Google Sign-In in the phone's browser
 * and automatically returns the user back into the app via `aimbook://auth`.
 */
export function AppAuthBridge({ stateParam }: AppAuthBridgeProps) {
  const validState = isValidHandoffState(stateParam) ? stateParam : null;
  const [signingIn, setSigningIn] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!deepLink) return;
    const timer = window.setTimeout(() => {
      window.location.href = deepLink;
    }, 350);
    return () => window.clearTimeout(timer);
  }, [deepLink]);

  const handleContinue = async () => {
    if (!validState || busyRef.current) return;
    busyRef.current = true;
    setSigningIn(true);
    setError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const idToken = credential?.idToken || null;
      const accessToken = credential?.accessToken || null;
      if (!idToken && !accessToken) {
        throw new Error('Google did not return a sign-in token. Please try again.');
      }
      const target = buildAppAuthDeepLink({
        state: validState,
        idToken,
        accessToken,
      });
      setSignedInEmail(result.user.email || result.user.displayName || 'your Google account');
      setDeepLink(target);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Sign-in popup was closed. Tap Continue with Google to try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.');
      }
    } finally {
      busyRef.current = false;
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#E9EFF7] flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-md bg-white border border-slate-300/90 rounded-2xl overflow-hidden shadow-[0_14px_34px_-16px_rgba(15,23,42,0.28)]">
        {/* Visual Banner with Bundled Photo & Logo */}
        <div className="relative h-40 bg-[#0F172A] overflow-hidden">
          <img
            src={heroStudyImg}
            alt="Aimbook study desk overlooking sky"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1220]/90 via-[#0B1220]/40 to-[#0B1220]/20 flex items-end p-5">
            <div className="inline-flex items-center gap-2.5">
              <AimbookLogo size={32} showText={false} />
              <div>
                <p className="font-display text-lg font-bold text-white leading-tight">Aimbook</p>
                <p className="text-[11px] font-medium text-blue-200">AFCAT &amp; CDS Squad Prep</p>
              </div>
            </div>
          </div>
        </div>

        <div className="p-7 text-center">
          {!validState ? (
            <>
              <h1 className="text-xl font-bold text-slate-950">Invalid App Login Link</h1>
              <p className="mt-2 text-sm text-slate-700 leading-relaxed">
                This sign-in page must be opened directly from the Aimbook Android app. Open the app
                and tap <strong>Sign in with Google</strong>.
              </p>
              <a
                href="/"
                className="mt-6 inline-flex items-center justify-center w-full px-5 py-3 text-sm font-semibold text-white bg-[#1D4ED8] rounded-xl hover:bg-[#1E40AF] transition-colors"
              >
                Open Aimbook Web
              </a>
            </>
          ) : deepLink ? (
            <>
              <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <h1 className="mt-4 text-xl font-bold text-slate-950">You’re signed in!</h1>
              <p className="mt-2 text-sm text-slate-700 leading-relaxed">
                Returning <strong className="text-slate-950">{signedInEmail}</strong> back to your
                Aimbook app automatically...
              </p>

              <a
                href={deepLink}
                className="mt-6 inline-flex items-center justify-center gap-2 w-full px-6 py-3.5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-xl shadow-[0_6px_16px_-4px_rgba(29,78,216,0.45)] hover:bg-[#1E40AF] transition-colors"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
                Open Aimbook App
              </a>
              <p className="mt-3 text-xs text-slate-600">
                If the app doesn’t open automatically, tap the button above.
              </p>

              <button
                type="button"
                onClick={() => {
                  setDeepLink(null);
                  setSignedInEmail(null);
                }}
                className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Use a different Google account
              </button>
            </>
          ) : (
            <>
              <h1 className="text-xl font-bold text-slate-950">Sign in to Aimbook App</h1>
              <p className="mt-2 text-sm text-slate-700 leading-relaxed">
                Choose your Google account below. Once signed in, you’ll be sent straight back into
                the Aimbook app automatically.
              </p>

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleContinue()}
                className="mt-6 inline-flex items-center justify-center gap-2.5 w-full px-6 py-3.5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-xl shadow-[0_6px_16px_-4px_rgba(29,78,216,0.45)] hover:bg-[#1E40AF] disabled:opacity-70 transition-colors cursor-pointer"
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
                {signingIn ? 'Opening Google...' : 'Continue with Google'}
              </button>

              {error && (
                <p role="alert" className="mt-4 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <a
                href="/"
                className="mt-5 inline-block text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Continue on website instead
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
