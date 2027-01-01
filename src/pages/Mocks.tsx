import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  Pause,
  Play,
  Search,
} from 'lucide-react';
import { AddTaskButton } from '../components/AddTaskButton';
import { useAimbook } from '../context/AimbookContext';
import { buildMockPaper, MOCK_CATALOG, MOCK_TRACK_META } from '../data/mockCatalog';
import type { MockTrack, NavTab } from '../types';
import { formatTimer } from '../utils/examEngine';

interface MocksProps {
  onNavigate: (tab: NavTab) => void;
  onBack?: () => void;
}

const TRACK_ORDER: MockTrack[] = ['AFCAT', 'CDS_ENG', 'CDS_MATH', 'CDS_GS'];

export function Mocks({ onNavigate, onBack }: MocksProps) {
  const {
    user,
    room,
    attemptsByTest,
    pausedAttempts,
    startExam,
    resumePausedExam,
    proposeTask,
    isTestInTasks,
    isMemberAttempted,
    getAttemptedMemberIds,
    readdTestAsTask,
    setSelectedCompareTestId,
    pushToast,
  } = useAimbook();
  const [activeTrack, setActiveTrack] = useState<MockTrack>('AFCAT');
  const [query, setQuery] = useState('');

  const trackMocks = useMemo(
    () => MOCK_CATALOG.filter((m) => m.track === activeTrack),
    [activeTrack],
  );

  const filteredMocks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return trackMocks;
    return trackMocks.filter(
      (m) => String(m.number).includes(q) || m.title.toLowerCase().includes(q),
    );
  }, [query, trackMocks]);

  if (!user || !room) return null;

  const doneCount = trackMocks.filter((m) => isMemberAttempted(m.id, user.uid)).length;
  const meta = MOCK_TRACK_META[activeTrack];
  const buddies = room.memberIds.filter((id) => id !== user.uid);
  const firstNameOf = (uid: string) => room.members[uid]?.name?.split(' ')[0] || 'Member';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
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
            Full Mocks (120)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            30 AFCAT (sectioned) · 30 CDS English · 30 CDS Maths · 30 CDS GS
          </p>
        </div>

        <div className="relative w-full md:w-60">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search mock number..."
            aria-label="Search mock number"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
          />
        </div>
      </section>

      {/* 4 Track Tabs */}
      <div
        role="tablist"
        aria-label="Full mock tracks"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2"
      >
        {TRACK_ORDER.map((track) => {
          const active = activeTrack === track;
          const tMeta = MOCK_TRACK_META[track];
          const tDone = MOCK_CATALOG.filter(
            (m) => m.track === track && isMemberAttempted(m.id, user.uid),
          ).length;
          return (
            <button
              key={track}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTrack(track);
                setQuery('');
              }}
              className={`text-left px-4 py-3 rounded-xl border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
              }`}
            >
              <p className="text-sm font-semibold">{tMeta.label}</p>
              <p
                className={`text-xs font-mono tabular-nums mt-0.5 ${
                  active ? 'text-blue-100' : 'text-slate-500'
                }`}
              >
                {tDone} / {tMeta.count} done
              </p>
            </button>
          );
        })}
      </div>

      {/* Selected Track Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          {meta.summary}
          {activeTrack === 'AFCAT' ? ' · Sections: English → GA → Maths → Reasoning' : ''}
        </span>
        <span className="font-mono tabular-nums text-slate-700">
          Showing {filteredMocks.length} of {meta.count} · {doneCount} completed
        </span>
      </div>

      {/* 30 Mock Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredMocks.map((entry) => {
          const map = attemptsByTest[entry.id] || {};
          const mine = map[user.uid];
          const submitted = Boolean(mine?.submitted) || isMemberAttempted(entry.id, user.uid);
          const attemptedIds = getAttemptedMemberIds(entry.id);
          const inTasks = isTestInTasks(entry.id);
          const someoneAttempted = attemptedIds.length > 0;
          const otherAttempted = buddies.some((bUid) => attemptedIds.includes(bUid));
          const showUnattemptedWarning = !submitted && (inTasks || otherAttempted);
          const paused = pausedAttempts[entry.id];

          return (
            <article
              key={entry.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-base font-semibold text-slate-900">{entry.title}</h2>
                  {submitted ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Done
                    </span>
                  ) : paused ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 shrink-0">
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      Paused
                    </span>
                  ) : null}
                </div>

                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {entry.questionCount} Qs · {entry.totalMarks} Marks · {formatTimer(entry.durationSeconds)} · +{entry.marking.correct}/{entry.marking.wrong}
                </p>

                {showUnattemptedWarning && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 pt-0.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    You haven&apos;t attempted this yet
                  </p>
                )}

                {/* Live Mutual Status per Squad Member (Dynamic real names) */}
                {buddies.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {buddies.map((bUid) => {
                      const bDone = isMemberAttempted(entry.id, bUid);
                      const bName = firstNameOf(bUid);
                      if (!bDone) {
                        return (
                          <span key={bUid} className="text-[11px] text-slate-500">
                            {bName}: Pending
                          </span>
                        );
                      }
                      return (
                        <button
                          key={bUid}
                          type="button"
                          onClick={() => {
                            if (submitted) {
                              setSelectedCompareTestId(entry.id);
                              onNavigate('compare');
                            } else {
                              pushToast(
                                `Complete ${entry.title} first to unlock ${bName}'s score and analytics.`,
                                'warning',
                              );
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer ${
                            submitted
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                          }`}
                        >
                          {!submitted && <Lock className="w-3 h-3" aria-hidden="true" />}
                          {bName} attempted
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <AddTaskButton
                  added={inTasks}
                  someoneAttempted={someoneAttempted}
                  onAdd={() =>
                    proposeTask(`Finish ${entry.title}`, entry.exam, entry.subject, {
                      id: entry.id,
                      title: entry.title,
                    })
                  }
                  onReadd={() => readdTestAsTask(buildMockPaper(entry))}
                  onAlreadyAdded={() =>
                    pushToast(`"${entry.title}" is already in Tasks.`, 'info')
                  }
                />

                <div className="flex items-center gap-2">
                  {submitted ? (
                    <>
                      {mine?.submitted && (
                        <span className="text-xs font-mono tabular-nums font-medium text-slate-800">
                          {mine.score} ({mine.accuracy}%)
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCompareTestId(entry.id);
                          onNavigate('compare');
                        }}
                        className="px-3.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Results
                      </button>
                    </>
                  ) : paused ? (
                    <button
                      type="button"
                      onClick={() => resumePausedExam(entry.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700 cursor-pointer"
                    >
                      <Play className="w-3 h-3" aria-hidden="true" />
                      Resume ({formatTimer(paused.remainingSec)})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startExam(buildMockPaper(entry))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                    >
                      <Play className="w-3 h-3" aria-hidden="true" />
                      Start Mock
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {filteredMocks.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No mocks match &ldquo;{query}&rdquo;.
        </div>
      )}
    </div>
  );
}
