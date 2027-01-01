import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Calendar,
  Lock,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { AddTaskButton } from '../components/AddTaskButton';
import { useAimbook } from '../context/AimbookContext';
import { buildMockPaper, buildTopicPaper, MOCK_CATALOG, TOPIC_PAPERS } from '../data/mockCatalog';
import type { TestAttempt, TestPaper } from '../types';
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

function firstNameOf(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || 'Member';
}

function formatNameList(names: string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

function formatShortDate(value?: string | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  // Parse YYYY-MM-DD in local time to avoid off-by-one UTC shifts
  const dateKeyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const d = dateKeyMatch
    ? new Date(Number(dateKeyMatch[1]), Number(dateKeyMatch[2]) - 1, Number(dateKeyMatch[3]))
    : new Date(trimmed);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(value?: string | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function toTimestamp(value?: string | null): number {
  if (!value) return 0;
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const dateKeyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const d = dateKeyMatch
    ? new Date(Number(dateKeyMatch[1]), Number(dateKeyMatch[2]) - 1, Number(dateKeyMatch[3]), 23, 59, 59)
    : new Date(trimmed);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export function Compare({ onBack }: CompareProps) {
  const {
    user,
    room,
    tasks,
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
    isMemberAttempted,
    getAttemptedMemberIds,
    readdTestAsTask,
    pushToast,
  } = useAimbook();

  const [activeTab, setActiveTab] = useState<'overview' | 'compare' | 'review'>('overview');
  const [selectedBuddyUid, setSelectedBuddyUid] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState<Record<number, string>>({});
  const [postingKey, setPostingKey] = useState<number | null>(null);
  const [retestBusy, setRetestBusy] = useState(false);
  const [questionFilter, setQuestionFilter] = useState<'ALL' | 'DISAGREE' | 'MISTAKES' | 'TIMESINK'>('ALL');
  const [showAllReview, setShowAllReview] = useState(false);

  // Index tasks by linkedTestId (preferring most recent if duplicated)
  const linkedTaskByTestId = useMemo(() => {
    const map = new Map<string, (typeof tasks)[number]>();
    for (const task of tasks) {
      if (!task.linkedTestId) continue;
      const existing = map.get(task.linkedTestId);
      if (!existing || toTimestamp(task.dateKey || task.createdAt) >= toTimestamp(existing.dateKey || existing.createdAt)) {
        map.set(task.linkedTestId, task);
      }
    }
    return map;
  }, [tasks]);

  // Build selectable list from: (1) room tests, (2) tasks with linkedTestId, (3) attempted mocks/topic papers
  const availablePapers = useMemo(() => {
    const map = new Map<string, TestPaper>();
    const addCatalogPaper = (testId: string) => {
      if (map.has(testId)) return;
      const mockEntry = MOCK_CATALOG.find((m) => m.id === testId);
      if (mockEntry) {
        map.set(testId, buildMockPaper(mockEntry));
        return;
      }
      const topicEntry = TOPIC_PAPERS.find((p) => p.id === testId);
      if (topicEntry) {
        map.set(testId, buildTopicPaper(topicEntry));
      }
    };

    for (const t of tests) map.set(t.id, t);
    for (const task of tasks) {
      if (task.linkedTestId) addCatalogPaper(task.linkedTestId);
    }
    for (const testId of Object.keys(attemptsByTest)) {
      addCatalogPaper(testId);
    }
    if (selectedCompareTestId) {
      addCatalogPaper(selectedCompareTestId);
    }

    const list = Array.from(map.values());
    // Sort newest first using task dateKey, paper createdAt, or latest attempt timestamp
    list.sort((a, b) => {
      const getSortTime = (paper: TestPaper) => {
        const task = linkedTaskByTestId.get(paper.id);
        const attempts = Object.values(attemptsByTest[paper.id] || {});
        const latestAttempt = attempts.reduce(
          (max, att) => Math.max(max, toTimestamp(att.submittedAt)),
          0,
        );
        return Math.max(
          latestAttempt,
          toTimestamp(task?.dateKey),
          toTimestamp(paper.createdAt),
        );
      };
      return getSortTime(b) - getSortTime(a);
    });
    return list;
  }, [attemptsByTest, linkedTaskByTestId, selectedCompareTestId, tasks, tests]);

  const getPaperMeta = (paper: TestPaper) => {
    const linkedTask = linkedTaskByTestId.get(paper.id) || null;
    const attempts = Object.values(attemptsByTest[paper.id] || {}).filter((a) => a.submitted);
    let earliestAttemptIso = '';
    let earliestTs = Infinity;
    for (const att of attempts) {
      const ts = toTimestamp(att.submittedAt);
      if (ts > 0 && ts < earliestTs) {
        earliestTs = ts;
        earliestAttemptIso = att.submittedAt || '';
      }
    }
    const rawDate = linkedTask?.dateKey || paper.createdAt || earliestAttemptIso;
    return {
      isTask: Boolean(linkedTask),
      linkedTask,
      dateLabel: formatShortDate(rawDate),
    };
  };

  const selectedTest =
    availablePapers.find((t) => t.id === selectedCompareTestId) || availablePapers[0] || null;
  const activeTestId = selectedTest?.id || '';
  const activeQuestionCount = selectedTest?.questions.length || 0;

  useEffect(() => {
    if (!activeTestId) return;
    if (!selectedCompareTestId) {
      setSelectedCompareTestId(activeTestId);
    }
    setQuestionFilter('ALL');
    setShowAllReview(false);
    setSelectedBuddyUid(null);
    void loadDoubtsForTest(activeTestId, activeQuestionCount);
  }, [activeTestId, activeQuestionCount, loadDoubtsForTest, selectedCompareTestId, setSelectedCompareTestId]);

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

  // Gather ALL room members (including self + every buddy who submitted or is still pending)
  const attemptedMemberIds = getAttemptedMemberIds(selectedTest.id);
  const memberIdsSet = new Set<string>([
    ...room.memberIds,
    ...Object.keys(testAttempts),
    ...attemptedMemberIds,
  ]);
  const allMemberIds = Array.from(memberIdsSet);
  const buddyIds = allMemberIds.filter((id) => id !== user.uid);

  const isSoloRoom = allMemberIds.length <= 1;
  const selectedMeta = getPaperMeta(selectedTest);

  const memberName = (uid: string) => {
    if (uid === user.uid) return user.name;
    if (room.members[uid]?.name) return room.members[uid].name;
    return room.memberIds.includes(uid) ? 'Squad Member' : 'Former Member';
  };

  const attemptedBuddyFirstNames = buddyIds
    .filter((id) => isMemberAttempted(selectedTest.id, id))
    .map((id) => firstNameOf(memberName(id)));

  const submittedBuddies = buddyIds
    .filter((id) => Boolean(testAttempts[id]?.submitted))
    .map((uid) => ({
      uid,
      name: memberName(uid),
      firstName: firstNameOf(memberName(uid)),
      attempt: testAttempts[uid],
    }));

  const pendingBuddies = buddyIds
    .filter((id) => !testAttempts[id]?.submitted)
    .map((uid) => ({
      uid,
      name: memberName(uid),
      firstName: firstNameOf(memberName(uid)),
    }));

  // Ranked leaderboard of ALL submitted members (You + every finished buddy)
  const rankedSubmitted: Array<{
    uid: string;
    name: string;
    firstName: string;
    isMe: boolean;
    attempt: TestAttempt;
    rank: number;
  }> = [];

  if (myAttempt?.submitted) {
    rankedSubmitted.push({
      uid: user.uid,
      name: user.name,
      firstName: firstNameOf(user.name),
      isMe: true,
      attempt: myAttempt,
      rank: 1,
    });
  }
  for (const b of submittedBuddies) {
    rankedSubmitted.push({
      uid: b.uid,
      name: b.name,
      firstName: b.firstName,
      isMe: false,
      attempt: b.attempt,
      rank: 1,
    });
  }
  rankedSubmitted.sort((a, b) => {
    if (b.attempt.score !== a.attempt.score) return b.attempt.score - a.attempt.score;
    if (b.attempt.accuracy !== a.attempt.accuracy) return b.attempt.accuracy - a.attempt.accuracy;
    return a.attempt.timeTakenSeconds - b.attempt.timeTakenSeconds;
  });
  rankedSubmitted.forEach((entry, idx) => {
    if (idx > 0) {
      const prev = rankedSubmitted[idx - 1];
      const tied =
        prev.attempt.score === entry.attempt.score &&
        prev.attempt.accuracy === entry.attempt.accuracy &&
        prev.attempt.timeTakenSeconds === entry.attempt.timeTakenSeconds;
      entry.rank = tied ? prev.rank : idx + 1;
    } else {
      entry.rank = 1;
    }
  });

  // Active buddy chosen for the head-to-head card inside the Compare tab
  const activeBuddy =
    submittedBuddies.find((b) => b.uid === selectedBuddyUid) ||
    submittedBuddies[0] ||
    null;

  const mySummary = myAttempt?.submitted
    ? scoreAttempt(selectedTest.questions, myAttempt.answers, selectedTest.marking, selectedTest.exam)
    : null;

  const h2h =
    myAttempt?.submitted && activeBuddy
      ? computeHeadToHead(selectedTest.questions, myAttempt, activeBuddy.attempt)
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
      if (questionFilter === 'DISAGREE') {
        if (submittedBuddies.length === 0) return false;
        return submittedBuddies.some((b) => {
          const bRight = b.attempt.answers[idx]?.selected === selectedTest.questions[idx].correctIndex;
          return bRight !== myRight;
        });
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
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-700">
            <span className="font-semibold text-slate-900">{selectedTest.title}</span>
            {selectedMeta.isTask && (
              <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md bg-blue-50 text-[#1D4ED8] border border-blue-200">
                Task
              </span>
            )}
            {selectedMeta.dateLabel && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                <Calendar className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                {selectedMeta.dateLabel}
              </span>
            )}
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {attemptedMemberIds.length} of {allMemberIds.length} attempted
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {isSoloRoom
              ? 'Your scores, accuracy, and question review unlock as soon as you submit.'
              : 'Scores and answers unlock as soon as you submit — compare across your entire Squad.'}
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
          <div className="w-full sm:w-80 lg:w-96">
            <label htmlFor="compare-test-select" className="sr-only">Choose a test</label>
            <select
              id="compare-test-select"
              value={selectedTest.id}
              onChange={(e) => setSelectedCompareTestId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {availablePapers.map((t) => {
                const meta = getPaperMeta(t);
                const suffix = [
                  meta.isTask ? '[Task]' : '',
                  meta.dateLabel ? meta.dateLabel : '',
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <option key={t.id} value={t.id}>
                    {suffix ? `${t.title} — ${suffix}` : t.title}
                  </option>
                );
              })}
            </select>
          </div>
          <AddTaskButton
            added={isTestInTasks(selectedTest.id)}
            someoneAttempted={attemptedMemberIds.length > 0}
            onAdd={() =>
              proposeTask(`Finish ${selectedTest.title}`, selectedTest.exam, selectedTest.subject, {
                id: selectedTest.id,
                title: selectedTest.title,
              })
            }
            onReadd={() => readdTestAsTask(selectedTest)}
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
            {isSoloRoom
              ? 'Submit your attempt to see your score, accuracy, and question review.'
              : attemptedBuddyFirstNames.length > 0
                ? `${formatNameList(attemptedBuddyFirstNames)} ${attemptedBuddyFirstNames.length === 1 ? 'has' : 'have'} already finished. Submit your own attempt to see everyone's scores and analytics.`
                : 'Your Squad’s scores stay hidden until you submit.'}
          </p>
          <p className="mt-2 text-xs font-medium text-rose-700">
            You haven&apos;t attempted this yet.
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

          {/* All Squad Members Score Cards (Ranked #1, #2, #3...) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {rankedSubmitted.map((entry) => (
              <div
                key={entry.uid}
                className={`bg-white border rounded-xl p-6 ${
                  entry.isMe ? 'border-[#1D4ED8]/40 ring-1 ring-[#1D4ED8]/10' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-semibold ${
                          entry.rank === 1 && rankedSubmitted.length > 1
                            ? 'text-amber-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {entry.rank === 1 && rankedSubmitted.length > 1 && (
                          <Trophy className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                        )}
                        #{entry.rank}
                      </span>
                      <span>
                        {entry.isMe
                          ? `You · ${EXAM_CONFIGS[selectedTest.exam].shortLabel}`
                          : 'Squad Member'}
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900 mt-0.5 truncate">
                      {entry.name}
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium shrink-0">
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    {entry.attempt.tabSwitches === 0
                      ? 'Clean'
                      : `${entry.attempt.tabSwitches} switch${entry.attempt.tabSwitches > 1 ? 'es' : ''}`}
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-4 font-mono tabular-nums">
                  <div>
                    <p className="text-xs text-slate-500 font-sans">Score</p>
                    <p className="text-2xl font-semibold text-slate-900 mt-0.5">
                      {entry.attempt.score}
                      <span className="text-xs text-slate-400 font-normal">/{mySummary.maxScore}</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-sans">Accuracy</p>
                    <p className="text-2xl font-semibold text-slate-900 mt-0.5">{entry.attempt.accuracy}%</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-sans">Time</p>
                    <p className="text-2xl font-semibold text-slate-900 mt-0.5">{formatTimer(entry.attempt.timeTakenSeconds)}</p>
                  </div>
                </div>
                {formatDateTime(entry.attempt.submittedAt) && (
                  <p className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500">
                    Submitted {formatDateTime(entry.attempt.submittedAt)}
                  </p>
                )}
              </div>
            ))}

            {pendingBuddies.map((b) => (
              <div
                key={b.uid}
                className="bg-white border border-dashed border-slate-300 rounded-xl p-6 flex flex-col justify-between"
              >
                <div>
                  <p className="text-xs text-amber-700 font-medium">Waiting for {b.firstName}</p>
                  <h2 className="mt-1 text-lg font-semibold text-slate-900 truncate">{b.name}</h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Their score will appear here automatically once they submit.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void nudgeMember(b.uid, selectedTest.title)}
                  className="mt-4 self-start inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                  Remind {b.firstName}
                </button>
              </div>
            ))}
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

          {/* TAB 2: Full Squad Leaderboard + Head-to-Head Picker */}
          {activeTab === 'compare' && (
            <div className="space-y-6">
              <section className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
                  Squad Leaderboard ({rankedSubmitted.length} submitted
                  {pendingBuddies.length > 0 ? ` · ${pendingBuddies.length} pending` : ''})
                </h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="text-xs text-slate-500 border-b border-slate-100">
                        <th className="py-2 pr-3 font-medium">Rank</th>
                        <th className="py-2 px-3 font-medium">Member</th>
                        <th className="py-2 px-3 font-medium text-right">Score</th>
                        <th className="py-2 px-3 font-medium text-right">Accuracy</th>
                        <th className="py-2 px-3 font-medium text-right">Right / Wrong / Skip</th>
                        <th className="py-2 px-3 font-medium text-right">Time</th>
                        <th className="py-2 pl-3 font-medium text-right">Submitted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {rankedSubmitted.map((entry) => (
                        <tr key={entry.uid} className={entry.isMe ? 'bg-blue-50/40' : undefined}>
                          <td className="py-2.5 pr-3 font-semibold text-slate-900">#{entry.rank}</td>
                          <td className="py-2.5 px-3 font-sans font-medium text-slate-900 whitespace-nowrap">
                            {entry.name}
                            {entry.isMe && <span className="ml-1.5 text-xs text-[#1D4ED8] font-normal">(You)</span>}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                            {entry.attempt.score}/{mySummary.maxScore}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-700">{entry.attempt.accuracy}%</td>
                          <td className="py-2.5 px-3 text-right text-slate-700 whitespace-nowrap">
                            <span className="text-emerald-700">{entry.attempt.correctCount}</span>
                            {' / '}
                            <span className="text-rose-700">{entry.attempt.wrongCount}</span>
                            {' / '}
                            <span className="text-slate-500">{entry.attempt.unattemptedCount}</span>
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-700">
                            {formatTimer(entry.attempt.timeTakenSeconds)}
                          </td>
                          <td className="py-2.5 pl-3 text-right font-sans text-xs text-slate-500 whitespace-nowrap">
                            {formatDateTime(entry.attempt.submittedAt) || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                {activeBuddy && h2h ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                      <h2 className="text-base font-semibold text-slate-900">
                        You vs {activeBuddy.firstName}
                      </h2>
                      {submittedBuddies.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                          {submittedBuddies.map((b) => (
                            <button
                              key={b.uid}
                              type="button"
                              onClick={() => setSelectedBuddyUid(b.uid)}
                              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                                activeBuddy.uid === b.uid
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {b.firstName}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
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
                        <p className="text-xs text-amber-900 mt-1">Only {activeBuddy.firstName} right</p>
                      </div>
                      <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
                        <p className="text-2xl font-mono font-bold text-rose-700">{h2h.sharedMistakes.length}</p>
                        <p className="text-xs text-rose-900 mt-1">Both missed</p>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-center py-6">
                    <p className="text-sm text-slate-600">
                      {isSoloRoom
                        ? 'You are studying solo in this room. Invite friends with your room code to compare question by question.'
                        : 'Waiting for other Squad members to finish before comparing question by question.'}
                    </p>
                  </div>
                )}
              </section>
            </div>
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
                {(showAllReview ? visibleIndices : visibleIndices.slice(0, 50)).map((qIdx) => {
                  const q = selectedTest.questions[qIdx];
                  const myAns = myAttempt.answers[qIdx];
                  const myRight = myAns?.selected === q.correctIndex;
                  const someoneMissed = submittedBuddies.some(
                    (b) => b.attempt.answers[qIdx]?.selected !== q.correctIndex,
                  );
                  const doubtKey = `${selectedTest.id}_${qIdx}`;
                  const messages = doubtsByKey[doubtKey] || [];

                  return (
                    <article key={q.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          Q{qIdx + 1} · {q.subject} · {q.chapter}
                        </span>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                          <span className={myRight ? 'text-emerald-700' : 'text-rose-700'}>
                            You: {myAns?.selected !== null && myAns?.selected !== undefined ? OPTION_LETTERS[myAns.selected] : '—'}
                          </span>
                          {submittedBuddies.map((b) => {
                            const bAns = b.attempt.answers[qIdx];
                            const bRight = bAns?.selected === q.correctIndex;
                            return (
                              <span
                                key={b.uid}
                                className={
                                  bAns?.selected === null || bAns?.selected === undefined
                                    ? 'text-slate-500'
                                    : bRight
                                      ? 'text-emerald-700'
                                      : 'text-rose-700'
                                }
                              >
                                {b.firstName}:{' '}
                                {bAns?.selected !== null && bAns?.selected !== undefined
                                  ? OPTION_LETTERS[bAns.selected]
                                  : '—'}
                              </span>
                            );
                          })}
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
                                  myRight && someoneMissed ? 'REVERSE_EXPLAIN' : 'DOUBT',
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
                                myRight && someoneMissed ? 'REVERSE_EXPLAIN' : 'DOUBT',
                              )
                            }
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <Send className="w-3 h-3" aria-hidden="true" />
                            {postingKey === qIdx
                              ? 'Posting...'
                              : myRight && someoneMissed
                                ? 'Add Tip'
                                : 'Post Note'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
                {visibleIndices.length > 50 && !showAllReview && (
                  <div className="text-center pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAllReview(true)}
                      className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Show all {visibleIndices.length} questions
                    </button>
                  </div>
                )}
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
