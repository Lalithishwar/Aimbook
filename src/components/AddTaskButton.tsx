import { useRef, useState } from 'react';
import { Check, ListPlus, Loader2 } from 'lucide-react';

interface AddTaskButtonProps {
  added: boolean;
  label?: string;
  addedLabel?: string;
  compact?: boolean;
  className?: string;
  onAdd: () => Promise<boolean>;
  onAlreadyAdded?: () => void;
}

export function AddTaskButton({
  added,
  label = 'Add Task',
  addedLabel = 'Added',
  compact = false,
  className = '',
  onAdd,
  onAlreadyAdded,
}: AddTaskButtonProps) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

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

  if (added) {
    return (
      <button
        type="button"
        aria-label={`${addedLabel} to tasks`}
        title="Already added to Squad tasks"
        onClick={() => void handleClick()}
        className={`animate-pop inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 font-medium cursor-default whitespace-nowrap ${
          compact ? 'px-2 py-1.5 text-xs' : 'px-2.5 py-1.5 text-xs'
        } ${className}`}
      >
        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {!compact && <span>{addedLabel}</span>}
      </button>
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
