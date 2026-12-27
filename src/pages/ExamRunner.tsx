import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Languages,
  LogOut,
  Pause,
  Play,
  Send,
} from 'lucide-react';
import { QuestionPalette } from '../components/QuestionPalette';
import { useAimbook } from '../context/AimbookContext';
import type {
  AnswerEntry,
  ConfidenceTag,
  ExamViewMode,
  LanguageMode,
  PausedAttempt,
  TestPaper,
} from '../types';
import { EXAM_CONFIGS, formatTimer } from '../utils/examEngine';

interface ExamRunnerProps {
  paper: TestPaper;
  resumeState?: PausedAttempt | null;
  onSubmitted: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function ExamRunner({ paper, resumeState, onSubmitted }: ExamRunnerProps) {
  const { submitAttempt, pauseAndExitExam, exitExam } = useAimbook();
  const isCDS = paper.exam === 'CDS';

  const initialIdx =
    resumeState && resumeState.testId === paper.id
      ? Math.max(0, Math.min(paper.questions.length - 1, resumeState.currentIdx))
      : 0;
  const initialAnswers: Record<number, AnswerEntry> =
    resumeState && resumeState.testId === paper.id
      ? resumeState.answers
      : { 0: { selected: null, visited: true, timeSec: 0 } };
  const initialRemaining =
    resumeState && resumeState.testId === paper.id
      ? Math.max(10, resumeState.remainingSec)
      : paper.durationSeconds;
  const initialSwitches =
    resumeState && resumeState.testId === paper.id ? resumeState.tabSwitches : 0;

  const [currentIdx, setCurrentIdx] = useState(initialIdx);
  const [answers, setAnswers] = useState<Record<number, AnswerEntry>>(initialAnswers);
  const [remainingSec, setRemainingSec] = useState(initialRemaining);
  const [tabSwitches, setTabSwitches] = useState(initialSwitches);
  const [language, setLanguage] = useState<LanguageMode>('EN');
  const [viewMode, setViewMode] = useState<ExamViewMode>('CBT');
  const [strikeMode, setStrikeMode] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  const currentIdxRef = useRef(currentIdx);
  const tabSwitchesRef = useRef(tabSwitches);
  const paperRef = useRef(paper);
  const submitAttemptRef = useRef(submitAttempt);
  const onSubmittedRef = useRef(onSubmitted);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  useEffect(() => {
    currentIdxRef.current = currentIdx;
  }, [currentIdx]);
  useEffect(() => {
    tabSwitchesRef.current = tabSwitches;
  }, [tabSwitches]);
  useEffect(() => {
    paperRef.current = paper;
  }, [paper]);
  useEffect(() => {
    submitAttemptRef.current = submitAttempt;
  }, [submitAttempt]);
  useEffect(() => {
    onSubmittedRef.current = onSubmitted;
  }, [onSubmitted]);

  // Compute section ranges dynamically (preserves AFCAT order: English -> GA -> Maths -> Reasoning)
  const sections = useMemo(() => {
    const groups: Array<{ subject: string; startIdx: number; endIdx: number; count: number }> = [];
    paper.questions.forEach((q, idx) => {
      const last = groups[groups.length - 1];
      if (!last || last.subject !== q.subject) {
        groups.push({ subject: q.subject, startIdx: idx, endIdx: idx, count: 1 });
      } else {
        last.endIdx = idx;
        last.count += 1;
      }
    });
    return groups;
  }, [paper.questions]);

  const showSectionBar = sections.length > 1;

  // Live countdown + per-question time tracking (strictly frozen while paused; stable interval avoids drift)
  useEffect(() => {
    if (isPaused) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          if (!submittedRef.current) {
            submittedRef.current = true;
            const currentPaper = paperRef.current;
            void submitAttemptRef
              .current(currentPaper, answersRef.current, currentPaper.durationSeconds, tabSwitchesRef.current)
              .then(() => onSubmittedRef.current());
          }
          return 0;
        }
        return prev - 1;
      });
      const idx = currentIdxRef.current;
      setAnswers((prev) => {
        const curr = prev[idx] || { selected: null, visited: true, timeSec: 0 };
        return { ...prev, [idx]: { ...curr, visited: true, timeSec: curr.timeSec + 1 } };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPaused]);

  // Fairness tab-switch badge detector (ignores while paused)
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && !isPaused) setTabSwitches((c) => c + 1);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isPaused]);

  const currentQuestion = paper.questions[currentIdx];
  const currentEntry: AnswerEntry = answers[currentIdx] || { selected: null, visited: true, timeSec: 0 };

  const goTo = (index: number) => {
    const bounded = Math.max(0, Math.min(paper.questions.length - 1, index));
    setCurrentIdx(bounded);
    setAnswers((prev) => ({
      ...prev,
      [bounded]: prev[bounded]
        ? { ...prev[bounded], visited: true }
        : { selected: null, visited: true, timeSec: 0 },
    }));
  };

  const selectOption = (optIdx: number, questionIdx = currentIdx) => {
    setAnswers((prev) => {
      const curr = prev[questionIdx] || { selected: null, visited: true, timeSec: 0 };
      return {
        ...prev,
        [questionIdx]: { ...curr, visited: true, selected: optIdx, tag: curr.tag || 'S' },
      };
    });
  };

  const toggleStrikeOption = (optIdx: number) => {
    setAnswers((prev) => {
      const curr = prev[currentIdx] || { selected: null, visited: true, timeSec: 0 };
      const list = new Set(curr.eliminatedOptions || []);
      if (list.has(optIdx)) list.delete(optIdx);
      else list.add(optIdx);
      return {
        ...prev,
        [currentIdx]: { ...curr, eliminatedOptions: Array.from(list) },
      };
    });
  };

  const clearResponse = () => {
    setAnswers((prev) => {
      const curr = prev[currentIdx] || { selected: null, visited: true, timeSec: 0 };
      return { ...prev, [currentIdx]: { ...curr, selected: null, tag: undefined } };
    });
  };

  const toggleMarkForReview = () => {
    setAnswers((prev) => {
      const curr = prev[currentIdx] || { selected: null, visited: true, timeSec: 0 };
      return { ...prev, [currentIdx]: { ...curr, markedForReview: !curr.markedForReview } };
    });
  };

  const setConfidenceTag = (tag: ConfidenceTag) => {
    setAnswers((prev) => {
      const curr = prev[currentIdx] || { selected: null, visited: true, timeSec: 0 };
      return { ...prev, [currentIdx]: { ...curr, tag } };
    });
  };

  const handlePauseAndExit = () => {
    pauseAndExitExam({
      testId: paper.id,
      paper,
      answers,
      currentIdx,
      remainingSec,
      tabSwitches,
      pausedAt: new Date().toISOString(),
    });
  };

  const handleFinalSubmit = async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    const elapsed = Math.max(1, paper.durationSeconds - remainingSec);
    await submitAttempt(paper, answers, elapsed, tabSwitches);
    onSubmitted();
  };

  const answeredCount = paper.questions.filter(
    (_, i) => answers[i]?.selected !== null && answers[i]?.selected !== undefined,
  ).length;
  const displayQText =
    isCDS && language === 'HI' && currentQuestion.qTextHi
      ? currentQuestion.qTextHi
      : currentQuestion.qText;
  const displayOptions =
    isCDS && language === 'HI' && currentQuestion.optionsHi
      ? currentQuestion.optionsHi
      : currentQuestion.options;

  const isLowTime = remainingSec < 120;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Exam Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
            {paper.title}
          </h1>
          <p className="text-xs text-slate-500 font-mono tabular-nums truncate">
            {EXAM_CONFIGS[paper.exam].shortLabel} · +{paper.marking.correct} / {paper.marking.wrong}
            {isCDS ? ' · 20% cutoff' : ''}
            {tabSwitches > 0 ? ` · ${tabSwitches} tab switch${tabSwitches > 1 ? 'es' : ''}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isCDS && !isPaused && (
            <>
              <button
                type="button"
                onClick={() => setLanguage((l) => (l === 'EN' ? 'HI' : 'EN'))}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Languages className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                {language === 'EN' ? 'EN / हिंदी' : 'हिंदी / EN'}
              </button>
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'CBT' ? 'OMR' : 'CBT'))}
                className="hidden md:inline-flex px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                {viewMode === 'CBT' ? 'OMR View' : 'CBT View'}
              </button>
            </>
          )}

          <div
            aria-label="Remaining exam time"
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border font-mono tabular-nums text-xs sm:text-sm font-semibold ${
              isPaused
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : isLowTime
                  ? 'bg-rose-50 border-rose-300 text-rose-700'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            {formatTimer(remainingSec)}
          </div>

          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            aria-label={isPaused ? 'Resume test' : 'Pause test'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg border cursor-pointer whitespace-nowrap transition-colors ${
              isPaused
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] hover:bg-[#1E40AF]'
                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {isPaused ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
            <span className="hidden sm:inline">{isPaused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmSubmit(true)}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            Submit
          </button>
        </div>
      </header>

      {/* Paused Screen — Strictly hides ALL questions & options */}
      {isPaused ? (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm animate-fade-in">
            <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
              <Pause className="w-6 h-6 text-amber-700" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">Test Paused</h2>
            <p className="mt-2 text-sm text-slate-600">
              All questions are hidden and your timer is frozen. Resume whenever you are ready.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 font-mono tabular-nums text-sm">
              <div>
                <p className="text-[11px] font-sans text-slate-500">Time Left</p>
                <p className="font-semibold text-slate-900 mt-0.5">{formatTimer(remainingSec)}</p>
              </div>
              <div>
                <p className="text-[11px] font-sans text-slate-500">Answered</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {answeredCount} / {paper.questions.length}
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setIsPaused(false)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                Resume Test
              </button>
              <button
                type="button"
                onClick={handlePauseAndExit}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Pause &amp; Exit (Save Progress)
              </button>
              <button
                type="button"
                onClick={() => setConfirmSubmit(true)}
                className="w-full py-2.5 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer"
              >
                Submit &amp; Exit
              </button>
            </div>
          </div>
        </main>
      ) : (
        <>
          {/* Section Navigation Bar (AFCAT & multi-section papers) */}
          {showSectionBar && (
            <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2">
              <div
                role="tablist"
                aria-label="Test sections"
                className="max-w-[1280px] mx-auto flex flex-wrap items-center gap-2"
              >
                {sections.map((sec) => {
                  const isActive = currentIdx >= sec.startIdx && currentIdx <= sec.endIdx;
                  let secAnswered = 0;
                  for (let i = sec.startIdx; i <= sec.endIdx; i += 1) {
                    if (answers[i]?.selected !== null && answers[i]?.selected !== undefined) {
                      secAnswered += 1;
                    }
                  }
                  return (
                    <button
                      key={`${sec.subject}-${sec.startIdx}`}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => goTo(sec.startIdx)}
                      className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span>{sec.subject}</span>
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          isActive ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {secAnswered}/{sec.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 xl:col-span-9 space-y-5">
              {viewMode === 'OMR' && isCDS ? (
                <section className="bg-white border border-slate-200 rounded-xl p-6">
                  <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">CDS OMR Bubble Sheet</h2>
                      <p className="text-xs text-slate-500 mt-0.5">Tap A, B, C, or D bubbles to mark your sheet rapidly.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewMode('CBT')}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Back to Question View
                    </button>
                  </div>
                  <div className="mt-4 divide-y divide-slate-100">
                    {paper.questions.map((q, qIdx) => {
                      const sel = answers[qIdx]?.selected;
                      return (
                        <div key={q.id} className="py-3.5 flex items-center justify-between gap-4">
                          <button
                            type="button"
                            onClick={() => {
                              goTo(qIdx);
                              setViewMode('CBT');
                            }}
                            className="text-sm font-mono tabular-nums font-medium text-slate-800 hover:text-[#1D4ED8] text-left cursor-pointer"
                          >
                            Q{qIdx + 1} · {q.chapter}
                          </button>
                          <div className="flex items-center gap-2.5">
                            {OPTION_LETTERS.map((letter, oIdx) => {
                              const filled = sel === oIdx;
                              return (
                                <button
                                  key={letter}
                                  type="button"
                                  aria-label={`Question ${qIdx + 1} Option ${letter}`}
                                  onClick={() => selectOption(oIdx, qIdx)}
                                  className={`w-9 h-9 rounded-full border font-mono text-xs font-semibold transition-colors cursor-pointer ${
                                    filled
                                      ? 'bg-slate-900 border-slate-900 text-white'
                                      : 'bg-white border-slate-400 text-slate-700 hover:border-slate-900'
                                  }`}
                                >
                                  {letter}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : (
                <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        Question {currentIdx + 1} of {paper.questions.length}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700">{currentQuestion.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>{currentQuestion.yearTag}</span>
                    </div>

                    <div className="flex items-center gap-3">
                      {isCDS && (
                        <button
                          type="button"
                          onClick={() => setStrikeMode((s) => !s)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                            strikeMode
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-300 hover:text-slate-900'
                          }`}
                        >
                          <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                          Strike-out {strikeMode ? 'On' : 'Off'}
                        </button>
                      )}
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        Spent {currentEntry.timeSec}s
                      </span>
                    </div>
                  </div>

                  <p className="mt-6 text-base sm:text-lg text-slate-900 leading-relaxed whitespace-pre-line">
                    {displayQText}
                  </p>

                  <div className="mt-6 space-y-3">
                    {displayOptions.map((optText, oIdx) => {
                      const selected = currentEntry.selected === oIdx;
                      const eliminated = currentEntry.eliminatedOptions?.includes(oIdx) ?? false;
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          onClick={() => {
                            if (strikeMode) {
                              toggleStrikeOption(oIdx);
                            } else {
                              selectOption(oIdx);
                            }
                          }}
                          className={`w-full text-left px-4 py-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                            selected
                              ? 'border-[#1D4ED8] bg-blue-50/70 text-slate-900'
                              : eliminated
                                ? 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                                : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-md border font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 ${
                              selected
                                ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                                : 'bg-slate-50 border-slate-300 text-slate-700'
                            }`}
                          >
                            {OPTION_LETTERS[oIdx]}
                          </span>
                          <span className="text-sm sm:text-base leading-snug">{optText}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Confidence Tag */}
                  <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500 mr-1">Confidence:</span>
                      {(
                        [
                          ['S', 'Sure'],
                          ['50', '50-50'],
                          ['?', 'Guess'],
                        ] as const
                      ).map(([code, label]) => {
                        const active = currentEntry.tag === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => setConfidenceTag(code)}
                            className={`px-3 py-1 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                              active
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={clearResponse}
                      className="text-xs font-medium text-slate-600 hover:text-rose-700 cursor-pointer"
                    >
                      Clear Response
                    </button>
                  </div>

                  {/* Navigation Footer */}
                  <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={currentIdx === 0}
                        onClick={() => goTo(currentIdx - 1)}
                        className="inline-flex items-center gap-1 px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                        Previous
                      </button>
                      <button
                        type="button"
                        onClick={toggleMarkForReview}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border cursor-pointer ${
                          currentEntry.markedForReview
                            ? 'bg-amber-50 border-amber-400 text-amber-900'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Bookmark className="w-4 h-4" aria-hidden="true" />
                        {currentEntry.markedForReview ? 'Unmark' : 'Review'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (currentIdx < paper.questions.length - 1) goTo(currentIdx + 1);
                        else setConfirmSubmit(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                    >
                      {currentIdx < paper.questions.length - 1 ? 'Save & Next' : 'Finish & Submit'}
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </section>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 px-1">
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={handlePauseAndExit}
                    className="font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Pause &amp; Exit
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSubmit(true)}
                    className="font-medium text-emerald-700 hover:underline cursor-pointer"
                  >
                    Submit &amp; Exit
                  </button>
                  <button
                    type="button"
                    onClick={exitExam}
                    className="text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Discard &amp; Exit
                  </button>
                </div>
                <span className="font-mono tabular-nums">
                  {answeredCount} / {paper.questions.length} answered
                </span>
              </div>
            </div>

            <div className="lg:col-span-4 xl:col-span-3 space-y-4">
              <QuestionPalette
                total={paper.questions.length}
                currentIndex={currentIdx}
                answers={answers}
                onSelect={goTo}
              />
              {isCDS && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                  <span>
                    CDS requires a 20% minimum sectional score. Results alert automatically if below cutoff.
                  </span>
                </div>
              )}
            </div>
          </main>
        </>
      )}

      {confirmSubmit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-exam-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
        >
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 animate-fade-in">
            <h3 id="submit-exam-title" className="text-base font-semibold text-slate-900">
              Submit &amp; Exit Test?
            </h3>
            <p className="mt-2 text-sm text-slate-600 font-mono tabular-nums">
              Answered: {answeredCount} / {paper.questions.length} · Remaining: {formatTimer(remainingSec)}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Your results unlock right away once you submit.
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmSubmit(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleFinalSubmit()}
                className="px-5 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Submit & Exit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
