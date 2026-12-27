import type { ExamMode } from '../types';
import { EXAM_CONFIGS } from '../utils/examEngine';

interface ExamModeToggleProps {
  value: ExamMode;
  onChange: (mode: ExamMode) => void;
}

const MODES: ExamMode[] = ['AFCAT', 'CDS'];

export function ExamModeToggle({ value, onChange }: ExamModeToggleProps) {
  return (
    <div
      role="tablist"
      aria-label="Exam mode selector"
      className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg"
    >
      {MODES.map((mode) => {
        const active = value === mode;
        return (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(mode)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
              active
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                : 'text-slate-600 hover:text-slate-900 border border-transparent'
            }`}
          >
            {EXAM_CONFIGS[mode].shortLabel}
          </button>
        );
      })}
    </div>
  );
}
