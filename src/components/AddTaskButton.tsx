import { useRef, useState } from 'react';
import { Check, ListPlus, Loader2, RotateCcw } from 'lucide-react';

interface AddTaskButtonProps {
  added: boolean;
  someoneAttempted?: boolean;
  label?: string;
  addedLabel?: string;
  readdLabel?: string;
  compact?: boolean;
  className?: string;
  onAdd: () => Promise<boolean>;
  onReadd?: () => Promise<boolean>;
  onAlreadyAdded?: () => void;
}

export function AddTaskButton({
  added,
  someoneAttempted = false,
  label = 'Add Task',
  addedLabel = 'Added',
  readdLabel = 'Re-add',
  compact = false,
  className = '',
  onAdd,
  onReadd,
  onAlreadyAdded,
}: AddTaskButtonProps) {
  const [busy, setBusy] = useState(false);
  const [readdBusy, setReaddBusy] = useState(false);
  const busyRef = useRef(false);
  const readdBusyRef = useRef(false);

  const handleClick = async () => {
    if (busyRef.current || busy) return;
    if (added) {
      onAlreadyAdded?.();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      await onAdd();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleReadd = async () => {
    if (!onReadd || readdBusyRef.current || readdBusy) return;
    readdBusyRef.current = true;
    setReaddBusy(true);
    try {
      await onReadd();
    } finally {
      readdBusyRef.current = false;
      setReaddBusy(false);
    }
  };

  if (added || someoneAttempted) {
    return (
      <div className={`inline-flex items-center gap-1.5 ${className}`}>
        {added && (
          <button
            type="button"
            aria-label={`${addedLabel} to tasks`}
            title="Already added to Squad tasks"
            onClick={() => void handleClick()}
            className={`animate-pop inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 font-medium cursor-default whitespace-nowrap ${
              compact ? 'px-2 py-1.5 text-xs' : 'px-2.5 py-1.5 text-xs'
            }`}
          >
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {!compact && <span>{addedLabel}</span>}
          </button>
        )}
        {onReadd && (
          <button
            type="button"
            disabled={readdBusy}
            aria-label={readdBusy ? 'Creating reattempt task' : `${readdLabel} as a new attempt task`}
            title="Add a fresh copy (Reattempt #2) to Squad Tasks for everyone"
            onClick={() => void handleReadd()}
            className={`inline-flex items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 text-[#1D4ED8] hover:bg-blue-100 disabled:opacity-60 font-medium cursor-pointer whitespace-nowrap ${
              compact ? 'px-2 py-1.5 text-xs' : 'px-2.5 py-1.5 text-xs'
            }`}
          >
            {readdBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            {!compact && <span>{readdBusy ? 'Adding...' : readdLabel}</span>}
          </button>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={busy}
      aria-label={busy ? 'Adding task' : label}
      title="Add as daily Squad task (default 22:30)"
      onClick={() => void handleClick()}
      className={`inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-[#1D4ED8] hover:border-blue-200 hover:bg-blue-50/50 disabled:opacity-60 font-medium cursor-pointer whitespace-nowrap ${
        compact ? 'p-1.5' : 'px-2.5 py-1.5 text-xs'
      } ${className}`}
    >
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        <ListPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      {!compact && <span>{busy ? 'Adding...' : label}</span>}
    </button>
  );
}
