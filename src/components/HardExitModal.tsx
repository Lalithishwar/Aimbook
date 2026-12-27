import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Lock, X } from 'lucide-react';
import { HARD_EXIT_PHRASE, validateHardExitPhrase } from '../utils/examEngine';

interface HardExitModalProps {
  open: boolean;
  roomName: string;
  onClose: () => void;
  onConfirmExit: () => Promise<void> | void;
}

const HOLD_DURATION_MS = 5000;

export function HardExitModal({ open, roomName, onClose, onConfirmExit }: HardExitModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [countdown, setCountdown] = useState(10);
  const [phrase, setPhrase] = useState('');
  const [holdProgress, setHoldProgress] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [pasteBlocked, setPasteBlocked] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setStep(1);
      setCountdown(10);
      setPhrase('');
      setHoldProgress(0);
      setExiting(false);
      setPasteBlocked(false);
      if (holdTimerRef.current) window.clearInterval(holdTimerRef.current);
      return;
    }
    if (step === 1 && countdown > 0) {
      const id = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
      return () => window.clearTimeout(id);
    }
  }, [open, step, countdown]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) window.clearInterval(holdTimerRef.current);
    };
  }, []);

  if (!open) return null;

  const stopHold = () => {
    if (holdTimerRef.current) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartRef.current = null;
    if (!exiting) setHoldProgress(0);
  };

  const startHold = () => {
    if (exiting || holdTimerRef.current) return;
    holdStartRef.current = Date.now();
    holdTimerRef.current = window.setInterval(() => {
      if (!holdStartRef.current) return;
      const elapsed = Date.now() - holdStartRef.current;
      const pct = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
      setHoldProgress(pct);
      if (elapsed >= HOLD_DURATION_MS) {
        if (holdTimerRef.current) {
          window.clearInterval(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        setExiting(true);
        void Promise.resolve(onConfirmExit()).then(() => {
          onClose();
        });
      }
    }, 50);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hard-exit-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" aria-hidden="true" />
            <div>
              <h3 id="hard-exit-title" className="text-base font-semibold text-slate-900">
                Leave {roomName}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Step {step} of 3 · Permanent room exit lock
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cancel leaving room"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === 1 && (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-slate-700 leading-relaxed">
              Rooms in Aimbook never expire automatically. Leaving removes your access to shared targets,
              past comparisons, doubt threads, and your squad streak for <strong>{roomName}</strong>.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Stay in Room
              </button>
              <button
                type="button"
                disabled={countdown > 0}
                onClick={() => setStep(2)}
                className="px-4 py-2 text-sm font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors cursor-pointer tabular-nums"
              >
                {countdown > 0 ? `Continue (${countdown}s)` : 'Continue to Step 2'}
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-5 space-y-4">
            <label htmlFor="hard-exit-phrase-input" className="block text-sm text-slate-700">
              Manually type <span className="font-mono font-semibold text-rose-700">{HARD_EXIT_PHRASE}</span> below (paste is disabled):
            </label>
            <input
              id="hard-exit-phrase-input"
              type="text"
              autoComplete="off"
              value={phrase}
              onPaste={(e) => {
                e.preventDefault();
                setPasteBlocked(true);
              }}
              onChange={(e) => {
                setPasteBlocked(false);
                setPhrase(e.target.value);
              }}
              placeholder={HARD_EXIT_PHRASE}
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-600"
            />
            {pasteBlocked && (
              <p className="text-xs text-rose-600">Paste is disabled. Type the phrase manually.</p>
            )}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!validateHardExitPhrase(phrase)}
                onClick={() => setStep(3)}
                className="px-4 py-2 text-sm font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                Proceed to Final Lock
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-5 space-y-5">
            <div className="flex items-center gap-2 text-sm text-slate-700">
              <Lock className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
              <span>Press and hold the button below for 5 full seconds to exit.</span>
            </div>

            <button
              type="button"
              onMouseDown={startHold}
              onMouseUp={stopHold}
              onMouseLeave={stopHold}
              onTouchStart={startHold}
              onTouchEnd={stopHold}
              onTouchCancel={stopHold}
              disabled={exiting}
              className="relative w-full h-12 rounded-lg border border-rose-600 bg-rose-50 text-rose-800 font-medium text-sm overflow-hidden select-none cursor-pointer"
            >
              <div
                style={{ width: `${holdProgress}%` }}
                className="absolute inset-y-0 left-0 bg-rose-600 transition-[width] duration-75"
                aria-hidden="true"
              />
              <span className={`relative z-10 tabular-nums ${holdProgress > 50 ? 'text-white' : ''}`}>
                {exiting
                  ? 'Leaving room...'
                  : holdProgress > 0
                    ? `Keep holding (${Math.ceil((100 - holdProgress) / 20)}s)`
                    : 'Hold for 5 Seconds to Leave Room'}
              </span>
            </button>

            <p className="text-xs text-slate-500 text-center">
              Releasing early resets the bar to 0%.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
