import type { AnswerEntry } from '../types';
import { getPaletteState } from '../utils/examEngine';

interface QuestionPaletteProps {
  total: number;
  currentIndex: number;
  answers: Record<number, AnswerEntry>;
  onSelect: (index: number) => void;
}

const STATE_STYLES = {
  not_visited: 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200',
  not_answered: 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100',
  answered: 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700',
  marked: 'bg-amber-100 text-amber-900 border-amber-400 hover:bg-amber-200',
  answered_marked: 'bg-[#1D4ED8] text-white border-[#1E40AF] hover:bg-[#1E40AF]',
};

export function QuestionPalette({ total, currentIndex, answers, onSelect }: QuestionPaletteProps) {
  let answered = 0;
  let notAnswered = 0;
  let marked = 0;
  let notVisited = 0;

  const states = Array.from({ length: total }, (_, idx) => {
    const st = getPaletteState(answers[idx]);
    if (st === 'answered' || st === 'answered_marked') answered += 1;
    if (st === 'not_answered') notAnswered += 1;
    if (st === 'marked' || st === 'answered_marked') marked += 1;
    if (st === 'not_visited') notVisited += 1;
    return st;
  });

  return (
    <aside aria-label="Question Palette" className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 className="text-sm font-semibold text-slate-900">Question Palette</h3>
        <span className="text-xs font-mono tabular-nums text-slate-500">{total} Qs</span>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2 py-4 text-xs text-slate-600 border-b border-slate-100">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-emerald-600 inline-block" aria-hidden="true" />
            Answered
          </span>
          <span className="font-mono tabular-nums font-medium text-slate-900">{answered}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-rose-100 border border-rose-300 inline-block" aria-hidden="true" />
            Skipped
          </span>
          <span className="font-mono tabular-nums font-medium text-slate-900">{notAnswered}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-amber-100 border border-amber-400 inline-block" aria-hidden="true" />
            Marked
          </span>
          <span className="font-mono tabular-nums font-medium text-slate-900">{marked}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-slate-100 border border-slate-200 inline-block" aria-hidden="true" />
            Unvisited
          </span>
          <span className="font-mono tabular-nums font-medium text-slate-900">{notVisited}</span>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-2 pt-4">
        {states.map((st, idx) => {
          const isCurrent = idx === currentIndex;
          const label = `Question ${idx + 1}: ${st.replace('_', ' ')}`;
          return (
            <button
              key={idx}
              type="button"
              aria-label={label}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => onSelect(idx)}
              className={`h-10 rounded-lg border text-xs font-mono tabular-nums font-medium transition-all cursor-pointer ${
                STATE_STYLES[st]
              } ${isCurrent ? 'ring-2 ring-slate-900 ring-offset-1' : ''}`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
