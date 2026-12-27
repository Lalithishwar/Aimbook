import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Lock,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { AddTaskButton } from '../components/AddTaskButton';
import { useAimbook } from '../context/AimbookContext';
import { buildMockPaper, buildTopicPaper, MOCK_CATALOG, TOPIC_PAPERS } from '../data/mockCatalog';
import type { TestPaper } from '../types';
import {
  computeHeadToHead,
  EXAM_CONFIGS,
  formatTimer,
  scoreAttempt,
} from '../utils/examEngine';

interface CompareProps {
  onBack?: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function Compare({ onBack }: CompareProps) {
  const {
    user,
    room,
    tests,
    attemptsByTest,
    doubtsByKey,
    selectedCompareTestId,
    setSelectedCompareTestId,
    addDoubtMessage,
    loadDoubtsForTest,
    nudgeMember,
    launchMistakeRetest,
    startExam,
    proposeTask,
    isTestInTasks,
    pushToast,
  } = useAimbook();

  const [activeTab, setActiveTab] = useState<'overview' | 'compare' | 'review'>('overview');
  const [draftNotes, setDraftNotes] = useState<Record<number, string>>({});
  const [postingKey, setPostingKey] = useState<number | null>(null);
  const [retestBusy, setRetestBusy] = useState(false);
  const [questionFilter, setQuestionFilter] = useState<'ALL' | 'DISAGREE' | 'MISTAKES' | 'TIMESINK'>('ALL');

  // Build selectable list including Daily tests + any attempted mocks or topic papers
  const availablePapers = useMemo(() => {
    const map = new Map<string, TestPaper>();
    for (const t of tests) map.set(t.id, t);

    for (const testId of Object.keys(attemptsByTest)) {
      if (map.has(testId)) continue;
      const mockEntry = MOCK_CATALOG.find((m) => m.id === testId);
      if (mockEntry) {
        map.set(testId, buildMockPaper(mockEntry));
        continue;
      }
      const topicEntry = TOPIC_PAPERS.find((p) => p.id === testId);
      if (topicEntry) {
        map.set(testId, buildTopicPaper(topicEntry));
      }
    }

    if (selectedCompareTestId && !map.has(selectedCompareTestId)) {
      const mockEntry = MOCK_CATALOG.find((m) => m.id === selectedCompareTestId);
      if (mockEntry) map.set(mockEntry.id, buildMockPaper(mockEntry));
      const topicEntry = TOPIC_PAPERS.find((p) => p.id === selectedCompareTestId);
      if (topicEntry) map.set(topicEntry.id, buildTopicPaper(topicEntry));
    }

    return Array.from(map.values());
  }, [attemptsByTest, selectedCompareTestId, tests]);

  const selectedTest =
    availablePapers.find((t) => t.id === selectedCompareTestId) || availablePapers[0] || null;
  const activeTestId = selectedTest?.id || '';
  const activeQuestionCount = selectedTest?.questions.length || 0;

  useEffect(() => {
    if (!activeTestId) return;
    setQuestionFilter('ALL');
    void loadDoubtsForTest(activeTestId, activeQuestionCount);
  }, [activeTestId, activeQuestionCount, loadDoubtsForTest]);

  if (!user || !room) return null;

  if (!selectedTest) {
    return (
      <div className="space-y-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back
          </button>
        )}
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h1 className="text-xl font-semibold text-slate-900">No results yet</h1>
          <p className="mt-2 text-sm text-slate-600">
            Take a mock or test to see your score and compare with your Squad.
          </p>
        </div>
      </div>
    );
  }

  const testAttempts = attemptsByTest[selectedTest.id] || {};
  const myAttempt = testAttempts[user.uid];
  const buddies = room.memberIds.filter((id) => id !== user.uid);
  const friendUid = buddies.find((id) => testAttempts[id]?.submitted) || buddies[0] || null;
  const friendAttempt = friendUid ? testAttempts[friendUid] : undefined;
  const friendFullName = friendUid ? room.members[friendUid]?.name || 'Friend' : 'Friend';
  const friendFirstName = friendFullName.split(' ')[0];

  const mySummary = myAttempt?.submitted
    ? scoreAttempt(selectedTest.questions, myAttempt.answers, selectedTest.marking, selectedTest.exam)
    : null;

  const bothSubmitted = Boolean(myAttempt?.submitted && friendAttempt?.submitted);
  const h2h =
    bothSubmitted && myAttempt && friendAttempt
      ? computeHeadToHead(selectedTest.questions, myAttempt, friendAttempt)
      : null;

  const handlePostNote = async (qIdx: number, kind: 'DOUBT' | 'REVERSE_EXPLAIN') => {
    if (postingKey === qIdx) return;
    const text = (draftNotes[qIdx] || '').trim();
    if (!text) return;
    setPostingKey(qIdx);
    try {
      await addDoubtMessage(selectedTest.id, qIdx, text, kind);
      setDraftNotes((prev) => ({ ...prev, [qIdx]: '' }));
    } finally {
      setPostingKey(null);
    }
  };

  const handleRetest = async () => {
    if (retestBusy) return;
    setRetestBusy(true);
    try {
      await launchMistakeRetest();
    } finally {
      setRetestBusy(false);
    }
  };

  const visibleIndices = selectedTest.questions
    .map((_, idx) => idx)
    .filter((idx) => {
      if (questionFilter === 'ALL') return true;
      if (questionFilter === 'TIMESINK') return mySummary?.timeSinkIndices.includes(idx) ?? false;
      if (!myAttempt) return true;
      const myRight = myAttempt.answers[idx]?.selected === selectedTest.questions[idx].correctIndex;
      if (questionFilter === 'MISTAKES') return !myRight;
      if (questionFilter === 'DISAGREE' && friendAttempt) {
        const frRight = friendAttempt.answers[idx]?.selected === selectedTest.questions[idx].correctIndex;
        return myRight !== frRight;
      }
      return true;
    });

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="min-w-0">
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
            Results
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Scores and answers unlock as soon as both members finish the test.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
          <div className="w-full sm:w-72">
            <label htmlFor="compare-test-select" className="sr-only">Choose a test</label>
            <select
              id="compare-test-select"
              value={selectedTest.id}
              onChange={(e) => setSelectedCompareTestId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white truncate"
            >
              {availablePapers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <AddTaskButton
            added={isTestInTasks(selectedTest.id)}
            onAdd={() =>
              proposeTask(`Finish ${selectedTest.title}`, selectedTest.exam, selectedTest.subject, {
                id: selectedTest.id,
                title: selectedTest.title,
              })
            }
            onAlreadyAdded={() =>
              pushToast(`"${selectedTest.title}" is already in Tasks.`, 'info')
            }
          />
          <button
            type="button"
            disabled={retestBusy}
            onClick={() => void handleRetest()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
            {retestBusy ? 'Building...' : 'Retry Wrong'}
          </button>
        </div>
      </section>

      {/* Locked State when self hasn't submitted */}
      {!myAttempt?.submitted && (
        <section className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto">
          <Lock className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-semibold text-slate-900">
            Finish this test to unlock results
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {friendAttempt?.submitted
              ? `${friendFirstName} has already finished. Submit your own attempt to see ${friendFirstName}'s score and analytics.`
              : 'Your friend’s score stays hidden until you both submit.'}
          </p>
          <button
            type="button"
            onClick={() => startExam(selectedTest)}
            className="mt-6 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
          >
            Start {selectedTest.title}
          </button>
        </section>
      )}

      {myAttempt?.submitted && mySummary && (
        <>
          {mySummary.cutoffPassed === false && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl px-5 py-3.5 flex items-center gap-3 text-sm text-rose-900">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" aria-hidden="true" />
              <span>
                <strong>Below 20% CDS sectional cutoff.</strong> Scored {mySummary.score} / {mySummary.maxScore} (target: {mySummary.cutoffTargetMarks}).
              </span>
            </div>
          )}

          {/* Side-by-Side Score Cards (Always visible & dynamic real names) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <p className="text-xs text-slate-500">You · {EXAM_CONFIGS[selectedTest.exam].shortLabel}</p>
                  <h2 className="text-lg font-semibold text-slate-900 mt-0.5">{user.name}</h2>
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  {myAttempt.tabSwitches === 0 ? 'Clean focus' : `${myAttempt.tabSwitches} switch${myAttempt.tabSwitches > 1 ? 'es' : ''}`}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-4 font-mono tabular-nums">
                <div>
                  <p className="text-xs text-slate-500 font-sans">Score</p>
                  <p className="text-2xl font-semibold text-slate-900 mt-0.5">
                    {myAttempt.score}
                    <span className="text-xs text-slate-400 font-normal">/{mySummary.maxScore}</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-sans">Accuracy</p>
                  <p className="text-2xl font-semibold text-slate-900 mt-0.5">{myAttempt.accuracy}%</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-sans">Time</p>
                  <p className="text-2xl font-semibold text-slate-900 mt-0.5">{formatTimer(myAttempt.timeTakenSeconds)}</p>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              {friendAttempt?.submitted ? (
                <>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div>
                      <p className="text-xs text-slate-500">Squad Friend</p>
                      <h2 className="text-lg font-semibold text-slate-900 mt-0.5">{friendFullName}</h2>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-700 font-medium">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                      {friendAttempt.tabSwitches === 0 ? 'Clean focus' : `${friendAttempt.tabSwitches} switch${friendAttempt.tabSwitches > 1 ? 'es' : ''}`}
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-4 font-mono tabular-nums">
                    <div>
                      <p className="text-xs text-slate-500 font-sans">Score</p>
                      <p className="text-2xl font-semibold text-slate-900 mt-0.5">
                        {friendAttempt.score}
                        <span className="text-xs text-slate-400 font-normal">/{mySummary.maxScore}</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 font-sans">Accuracy</p>
                      <p className="text-2xl font-semibold text-slate-900 mt-0.5">{friendAttempt.accuracy}%</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 font-sans">Time</p>
                      <p className="text-2xl font-semibold text-slate-900 mt-0.5">{formatTimer(friendAttempt.timeTakenSeconds)}</p>
                    </div>
                  </div>
                </>
              ) : (
                <div className="h-full flex flex-col justify-center items-start">
                  <p className="text-xs text-amber-700 font-medium">Waiting for {friendFirstName}</p>
                  <h2 className="mt-1 text-base font-semibold text-slate-900">Your score is saved</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    When {friendFirstName} finishes, full comparison unlocks automatically.
                  </p>
                  {friendUid && (
                    <button
                      type="button"
                      onClick={() => void nudgeMember(friendUid, selectedTest.title)}
                      className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                      Remind {friendFirstName}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 3 Clean Analytics Tabs */}
          <div
            role="tablist"
            aria-label="Results sections"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl"
          >
            {(
              [
                ['overview', 'Overview'],
                ['compare', 'Compare'],
                ['review', 'Review & Tips'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
                className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg cursor-pointer transition-colors ${
                  activeTab === id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* TAB 1: Overview */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
                  Your Summary
                </h2>
                <div className="grid grid-cols-3 gap-4 text-center font-mono tabular-nums">
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                    <p className="text-xl font-bold text-emerald-700">{myAttempt.correctCount}</p>
                    <p className="text-xs font-sans text-emerald-800 mt-0.5">Correct</p>
                  </div>
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg">
                    <p className="text-xl font-bold text-rose-700">{myAttempt.wrongCount}</p>
                    <p className="text-xs font-sans text-rose-800 mt-0.5">Wrong</p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-xl font-bold text-slate-700">{myAttempt.unattemptedCount}</p>
                    <p className="text-xs font-sans text-slate-600 mt-0.5">Skipped</p>
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  Slow questions (took extra time): <strong className="font-mono text-slate-900">{mySummary.timeSinkIndices.length}</strong>
                </p>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
                  Guess Stats
                </h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="text-xs text-slate-500 border-b border-slate-100">
                        <th className="py-2 pr-4 font-medium">Confidence</th>
                        <th className="py-2 px-3 font-medium text-right">Qs</th>
                        <th className="py-2 px-3 font-medium text-right">Accuracy</th>
                        <th className="py-2 pl-3 font-medium text-right">Net Marks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {mySummary.guessROI.map((b) => (
                        <tr key={b.tag}>
                          <td className="py-2.5 pr-4 font-sans text-slate-800">{b.label}</td>
                          <td className="py-2.5 px-3 text-right text-slate-700">{b.attempted}</td>
                          <td className="py-2.5 px-3 text-right text-slate-700">{b.accuracy}%</td>
                          <td className={`py-2.5 pl-3 text-right font-semibold ${b.netMarks > 0 ? 'text-emerald-700' : b.netMarks < 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                            {b.netMarks > 0 ? `+${b.netMarks}` : b.netMarks}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: Head-to-Head Compare */}
          {activeTab === 'compare' && (
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              {h2h ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-center">
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                    <p className="text-2xl font-mono font-bold text-emerald-700">{h2h.sharedCorrect.length}</p>
                    <p className="text-xs text-emerald-900 mt-1">Both got right</p>
                  </div>
                  <div className="p-4 rounded-xl bg-blue-50 border border-blue-200">
                    <p className="text-2xl font-mono font-bold text-[#1D4ED8]">{h2h.mySoloWins.length}</p>
                    <p className="text-xs text-blue-900 mt-1">Only you right</p>
                  </div>
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                    <p className="text-2xl font-mono font-bold text-amber-700">{h2h.friendSoloWins.length}</p>
                    <p className="text-xs text-amber-900 mt-1">Only {friendFirstName} right</p>
                  </div>
                  <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
                    <p className="text-2xl font-mono font-bold text-rose-700">{h2h.sharedMistakes.length}</p>
                    <p className="text-xs text-rose-900 mt-1">Both missed</p>
                  </div>
                </div>
              ) : (
                <div className="text-center py-6">
                  <p className="text-sm text-slate-600">
                    Waiting for {friendFirstName} to finish this test before comparing question by question.
                  </p>
                </div>
              )}
            </section>
          )}

          {/* TAB 3: Review & Tips */}
          {activeTab === 'review' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium text-slate-700">
                  Showing {visibleIndices.length} of {selectedTest.questions.length} questions
                </p>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                  {(
                    [
                      ['ALL', 'All'],
                      ['MISTAKES', 'My Mistakes'],
                      ['DISAGREE', 'Split Calls'],
                      ['TIMESINK', 'Slow Qs'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setQuestionFilter(val)}
                      className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        questionFilter === val
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                {visibleIndices.slice(0, 50).map((qIdx) => {
                  const q = selectedTest.questions[qIdx];
                  const myAns = myAttempt.answers[qIdx];
                  const frAns = friendAttempt?.answers[qIdx];
                  const myRight = myAns?.selected === q.correctIndex;
                  const frRight = frAns?.selected === q.correctIndex;
                  const doubtKey = `${selectedTest.id}_${qIdx}`;
                  const messages = doubtsByKey[doubtKey] || [];

                  return (
                    <article key={q.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          Q{qIdx + 1} · {q.subject} · {q.chapter}
                        </span>
                        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                          <span className={myRight ? 'text-emerald-700' : 'text-rose-700'}>
                            You: {myAns?.selected !== null && myAns?.selected !== undefined ? OPTION_LETTERS[myAns.selected] : '—'}
                          </span>
                          {friendAttempt?.submitted && (
                            <span className={frRight ? 'text-emerald-700' : 'text-rose-700'}>
                              {friendFirstName}: {frAns?.selected !== null && frAns?.selected !== undefined ? OPTION_LETTERS[frAns.selected] : '—'}
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="text-sm text-slate-900 whitespace-pre-line">{q.qText}</p>
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5">
                        <strong className="text-slate-900">
                          Answer: {OPTION_LETTERS[q.correctIndex]} ({q.options[q.correctIndex]}).
                        </strong>{' '}
                        {q.explanation}
                      </p>

                      <div className="pt-2 border-t border-slate-100 space-y-2.5">
                        {messages.map((m) => (
                          <div key={m.id} className="text-xs text-slate-700 flex items-start gap-2">
                            <MessageSquare className="w-3.5 h-3.5 text-[#1D4ED8] mt-0.5 shrink-0" aria-hidden="true" />
                            <p>
                              <span className="font-semibold text-slate-900">{m.senderName.split(' ')[0]}</span>
                              : {m.text}
                            </p>
                          </div>
                        ))}
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            aria-label={`Add tip for Question ${qIdx + 1}`}
                            value={draftNotes[qIdx] || ''}
                            onChange={(e) => setDraftNotes((prev) => ({ ...prev, [qIdx]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                void handlePostNote(
                                  qIdx,
                                  bothSubmitted && myRight && !frRight ? 'REVERSE_EXPLAIN' : 'DOUBT',
                                );
                              }
                            }}
                            placeholder="Write a quick tip or doubt..."
                            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
                          />
                          <button
                            type="button"
                            disabled={postingKey === qIdx || !(draftNotes[qIdx] || '').trim()}
                            onClick={() =>
                              void handlePostNote(
                                qIdx,
                                bothSubmitted && myRight && !frRight ? 'REVERSE_EXPLAIN' : 'DOUBT',
                              )
                            }
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <Send className="w-3 h-3" aria-hidden="true" />
                            {postingKey === qIdx
                              ? 'Posting...'
                              : bothSubmitted && myRight && !frRight
                                ? 'Add Tip'
                                : 'Post Note'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
                {visibleIndices.length === 0 && (
                  <p className="text-sm text-slate-500 text-center py-8 bg-white border border-slate-200 rounded-xl">
                    No questions match this filter.
                  </p>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
