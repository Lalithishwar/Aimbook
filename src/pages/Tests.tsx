import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  Pause,
  Play,
  Sparkles,
} from 'lucide-react';
import { AddTaskButton } from '../components/AddTaskButton';
import { AITestModal, type AITestPrefill } from '../components/AITestModal';
import { ExamModeToggle } from '../components/ExamModeToggle';
import { useAimbook } from '../context/AimbookContext';
import { buildMockPaper, buildTopicPaper, MOCK_CATALOG, TOPIC_PAPERS } from '../data/mockCatalog';
import type { NavTab, RoomTask, TestPaper, TopicPaperEntry } from '../types';
import {
  calculateAutoDurationSeconds,
  EXAM_CONFIGS,
  formatTimer,
  getTestSourceLabel,
} from '../utils/examEngine';

interface TestsProps {
  onNavigate: (tab: NavTab) => void;
  onBack?: () => void;
}

type TestsSubTab = 'daily' | 'topics' | 'practice';
type DailyFilter = 'ALL' | 'PENDING' | 'ATTEMPTED' | 'TASKS';

function formatShortDate(isoOrKey?: string | null): string | null {
  if (!isoOrKey) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoOrKey);
  if (dateOnly) {
    const d = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const d = new Date(isoOrKey);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateWithTime(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const datePart = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const timePart = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return `${datePart}, ${timePart}`;
}

function toTimestamp(val?: string | null): number {
  if (!val) return 0;
  const t = new Date(val).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export function Tests({ onNavigate, onBack }: TestsProps) {
  const {
    user,
    room,
    tasks,
    tests,
    questionBank,
    attemptsByTest,
    pausedAttempts,
    platformSettings,
    setExamMode,
    createTestPaper,
    buildChapterDrill,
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

  const [subTab, setSubTab] = useState<TestsSubTab>('daily');
  const [dailyFilter, setDailyFilter] = useState<DailyFilter>('ALL');
  const [topicSubjectFilter, setTopicSubjectFilter] = useState<string>('ALL');
  const [drillSubject, setDrillSubject] = useState('All');
  const [drillChapter, setDrillChapter] = useState('All');
  const [drillCount, setDrillCount] = useState(10);
  const [statementOnly, setStatementOnly] = useState(false);
  const [showAIModal, setShowAIModal] = useState(false);
  const [aiPrefill, setAiPrefill] = useState<AITestPrefill | null>(null);
  const [drillBusy, setDrillBusy] = useState(false);
  const drillBusyRef = useRef(false);

  const examKey = user?.examMode || 'AFCAT';

  const availableSubjects = useMemo(() => {
    const set = new Set(questionBank.filter((q) => q.exam === examKey).map((q) => q.subject));
    return ['All', ...Array.from(set)];
  }, [examKey, questionBank]);

  const availableChapters = useMemo(() => {
    const pool = questionBank.filter(
      (q) => q.exam === examKey && (drillSubject === 'All' || q.subject === drillSubject),
    );
    return ['All', ...Array.from(new Set(pool.map((q) => q.chapter)))];
  }, [drillSubject, examKey, questionBank]);

  const examTopicPapers = useMemo(
    () => TOPIC_PAPERS.filter((p) => p.exam === examKey),
    [examKey],
  );

  const topicSubjects = useMemo(() => EXAM_CONFIGS[examKey].subjects, [examKey]);

  const groupedTopics = useMemo(() => {
    const filtered =
      topicSubjectFilter === 'ALL'
        ? examTopicPapers
        : examTopicPapers.filter((p) => p.subject === topicSubjectFilter);
    const map = new Map<string, { subject: string; topic: string; papers: TopicPaperEntry[] }>();
    for (const p of filtered) {
      const key = `${p.subject}::${p.topic}`;
      if (!map.has(key)) map.set(key, { subject: p.subject, topic: p.topic, papers: [] });
      map.get(key)!.papers.push(p);
    }
    return Array.from(map.values());
  }, [examTopicPapers, topicSubjectFilter]);

  // Unified Daily Tests: includes every room test, admin/AI/drill/reattempt test,
  // every test linked as a Task, AND every test attempted by anyone (Mocks, Topic Papers, Practice).
  const dailyTestRows = useMemo(() => {
    const paperMap = new Map<string, TestPaper>();
    const registerById = (id: string): TestPaper | null => {
      if (paperMap.has(id)) return paperMap.get(id)!;
      const inTests = tests.find((t) => t.id === id);
      if (inTests) {
        paperMap.set(id, inTests);
        return inTests;
      }
      const inMocks = MOCK_CATALOG.find((m) => m.id === id);
      if (inMocks) {
        const built = buildMockPaper(inMocks);
        paperMap.set(id, built);
        return built;
      }
      const inTopics = TOPIC_PAPERS.find((p) => p.id === id);
      if (inTopics) {
        const built = buildTopicPaper(inTopics);
        paperMap.set(id, built);
        return built;
      }
      return null;
    };

    for (const t of tests) paperMap.set(t.id, t);

    const taskByTestId = new Map<string, RoomTask>();
    for (const task of tasks) {
      if (!task.linkedTestId) continue;
      registerById(task.linkedTestId);
      const prev = taskByTestId.get(task.linkedTestId);
      if (!prev || toTimestamp(task.createdAt) > toTimestamp(prev.createdAt)) {
        taskByTestId.set(task.linkedTestId, task);
      }
    }

    for (const testId of Object.keys(attemptsByTest)) {
      registerById(testId);
    }

    const myUid = user?.uid || '';
    const rows = Array.from(paperMap.values()).map((paper) => {
      const linkedTask = taskByTestId.get(paper.id) || null;
      const attMap = attemptsByTest[paper.id] || {};
      const myAttempt = myUid ? attMap[myUid] : undefined;
      const submitted = Boolean(myAttempt?.submitted) || (myUid ? isMemberAttempted(paper.id, myUid) : false);
      const attemptedIds = getAttemptedMemberIds(paper.id);
      const someoneAttempted = attemptedIds.length > 0;
      const myAttemptedAtIso = myAttempt?.submitted ? myAttempt.submittedAt || null : null;
      const latestAttemptTs = Object.values(attMap).reduce((max, att) => {
        if (!att?.submitted || !att.submittedAt) return max;
        return Math.max(max, toTimestamp(att.submittedAt));
      }, 0);
      const taskDateTs = linkedTask ? toTimestamp(linkedTask.createdAt) : 0;
      const paperCreatedTs = toTimestamp(paper.createdAt);
      const sortTs = Math.max(
        toTimestamp(myAttemptedAtIso),
        latestAttemptTs,
        taskDateTs,
        paperCreatedTs,
      );

      return {
        paper,
        sourceLabel: getTestSourceLabel(paper.source),
        linkedTask,
        isTask: Boolean(linkedTask),
        myAttempt,
        submitted,
        someoneAttempted,
        myAttemptedAtIso,
        latestAttemptAtIso: latestAttemptTs > 0 ? new Date(latestAttemptTs).toISOString() : null,
        dateDisplay: linkedTask
          ? formatShortDate(linkedTask.dateKey || linkedTask.createdAt)
          : formatShortDate(paper.createdAt),
        sortTs,
      };
    });

    rows.sort((a, b) => b.sortTs - a.sortTs);
    return rows;
  }, [attemptsByTest, getAttemptedMemberIds, isMemberAttempted, tasks, tests, user?.uid]);

  const filteredDailyRows = useMemo(() => {
    if (dailyFilter === 'PENDING') return dailyTestRows.filter((r) => !r.submitted);
    if (dailyFilter === 'ATTEMPTED') return dailyTestRows.filter((r) => r.submitted);
    if (dailyFilter === 'TASKS') return dailyTestRows.filter((r) => r.isTask);
    return dailyTestRows;
  }, [dailyFilter, dailyTestRows]);

  if (!user || !room) return null;

  const buddies = room.memberIds.filter((id) => id !== user.uid);
  const firstNameOf = (uid: string) => room.members[uid]?.name?.split(' ')[0] || 'Member';

  const autoDrillSeconds = calculateAutoDurationSeconds(
    user.examMode,
    drillCount,
    drillSubject === 'All' ? '' : drillSubject,
  );

  const handleLaunchDrill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (drillBusyRef.current || drillBusy) return;
    drillBusyRef.current = true;
    setDrillBusy(true);
    try {
      const paper = await buildChapterDrill({
        exam: user.examMode,
        subject: drillSubject,
        chapter: drillChapter,
        count: drillCount,
        statementOnly,
      });
      startExam(paper);
    } finally {
      drillBusyRef.current = false;
      setDrillBusy(false);
    }
  };

  const renderMemberBadges = (paperId: string, paperTitle: string, iSubmitted: boolean) => {
    const attemptedIds = getAttemptedMemberIds(paperId);
    const inTasks = isTestInTasks(paperId);
    const otherAttempted = buddies.some((bUid) => attemptedIds.includes(bUid));
    const showUnattemptedWarning = !iSubmitted && (inTasks || otherAttempted);

    if (buddies.length === 0 && !showUnattemptedWarning) return null;
    return (
      <div className="space-y-1.5 mt-2">
        {showUnattemptedWarning && (
          <p className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            You haven&apos;t attempted this yet
          </p>
        )}
        {buddies.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {buddies.map((bUid) => {
              const bDone = isMemberAttempted(paperId, bUid);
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
                    if (iSubmitted) {
                      setSelectedCompareTestId(paperId);
                      onNavigate('compare');
                    } else {
                      pushToast(`Complete ${paperTitle} first to see ${bName}'s score.`, 'warning');
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer ${
                    iSubmitted
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {!iSubmitted && <Lock className="w-3 h-3" aria-hidden="true" />}
                  {bName} attempted
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const openAIForTopic = (subject: string, topic: string) => {
    setAiPrefill({ exam: user.examMode, subject, topic, mode: 'TOPIC' });
    setShowAIModal(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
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
            Tests
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Daily tests, 5×10 topic papers per chapter, and quick practice.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <ExamModeToggle
            value={user.examMode}
            onChange={(m) => {
              void setExamMode(m);
              setTopicSubjectFilter('ALL');
            }}
          />
          {platformSettings.allowAiGeneration && (
            <button
              type="button"
              onClick={() => {
                setAiPrefill(null);
                setShowAIModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              Create AI Test
            </button>
          )}
        </div>
      </section>

      {/* Clean 3 Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Test categories"
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl"
      >
        {(
          [
            ['daily', `Daily Tests (${dailyTestRows.length})`],
            ['topics', `Topic Papers (${examTopicPapers.length})`],
            ['practice', 'Practice'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subTab === id}
            onClick={() => setSubTab(id)}
            className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              subTab === id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Daily Tests */}
      {subTab === 'daily' && (
        <section aria-label="Daily and shared tests" className="space-y-3">
          {dailyTestRows.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['ALL', `All (${dailyTestRows.length})`],
                  ['PENDING', `Pending for me (${dailyTestRows.filter((r) => !r.submitted).length})`],
                  ['ATTEMPTED', `Attempted (${dailyTestRows.filter((r) => r.submitted).length})`],
                  ['TASKS', `Tasks (${dailyTestRows.filter((r) => r.isTask).length})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDailyFilter(id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                    dailyFilter === id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {filteredDailyRows.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  {dailyTestRows.length === 0
                    ? 'No tests yet. Create one from PYQs using AI or attempt any Mock / Topic Paper.'
                    : 'No tests match this filter.'}
                </p>
                {dailyTestRows.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAiPrefill(null);
                      setShowAIModal(true);
                    }}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                  >
                    Create AI Test
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDailyFilter('ALL')}
                    className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Show All Tests
                  </button>
                )}
              </div>
            ) : (
              filteredDailyRows.map((row) => {
                const { paper, sourceLabel, isTask, myAttempt: mine, submitted, someoneAttempted, myAttemptedAtIso, latestAttemptAtIso, dateDisplay } = row;
                const paused = pausedAttempts[paper.id];
                const attemptedDateLabel = submitted
                  ? formatDateWithTime(myAttemptedAtIso)
                  : someoneAttempted
                    ? formatShortDate(latestAttemptAtIso)
                    : null;

                return (
                  <div
                    key={paper.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">{paper.title}</p>
                        <span className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-slate-200 bg-slate-50 text-slate-700">
                          {sourceLabel}
                        </span>
                        {isTask && (
                          <span className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-blue-200 bg-blue-50 text-[#1D4ED8]">
                            Task
                          </span>
                        )}
                        {submitted && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Done
                          </span>
                        )}
                        {!submitted && paused && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                            Paused
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                        {paper.exam} · {paper.subject} · {paper.questions.length} Qs ·{' '}
                        {formatTimer(paper.durationSeconds)} · +{paper.marking.correct} / {paper.marking.wrong}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {isTask && dateDisplay ? `Task: ${dateDisplay}` : dateDisplay ? `Date: ${dateDisplay}` : ''}
                        {attemptedDateLabel
                          ? `${dateDisplay ? ' · ' : ''}${submitted ? 'Attempted' : 'Latest attempt'}: ${attemptedDateLabel}`
                          : ''}
                      </p>
                      {renderMemberBadges(paper.id, paper.title, submitted)}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <AddTaskButton
                        added={isTestInTasks(paper.id)}
                        someoneAttempted={someoneAttempted}
                        onAdd={() =>
                          proposeTask(`Finish ${paper.title}`, paper.exam, paper.subject, {
                            id: paper.id,
                            title: paper.title,
                          })
                        }
                        onReadd={() => readdTestAsTask(paper)}
                        onAlreadyAdded={() =>
                          pushToast(`"${paper.title}" is already in Tasks.`, 'info')
                        }
                      />

                      {submitted ? (
                        <>
                          {mine?.submitted && (
                            <span className="text-xs font-mono tabular-nums text-emerald-700 font-medium px-1">
                              {mine.score} ({mine.accuracy}%)
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCompareTestId(paper.id);
                              onNavigate('compare');
                            }}
                            className="px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                          >
                            Results
                          </button>
                        </>
                      ) : paused ? (
                        <button
                          type="button"
                          onClick={() => resumePausedExam(paper.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700 cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          Resume ({formatTimer(paused.remainingSec)})
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startExam(paper)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          Start Test
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* TAB 2: Topic-Wise Papers (5 sets × 10 Qs per big topic) */}
      {subTab === 'topics' && (
        <section aria-label="Topic-wise PYQ papers" className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTopicSubjectFilter('ALL')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                topicSubjectFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All Subjects
            </button>
            {topicSubjects.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setTopicSubjectFilter(s)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                  topicSubjectFilter === s
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="space-y-5">
            {groupedTopics.map((group) => (
              <div
                key={`${group.subject}-${group.topic}`}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <p className="text-[11px] font-medium text-[#1D4ED8]">
                      {user.examMode} · {group.subject}
                    </p>
                    <h2 className="text-base font-semibold text-slate-900 mt-0.5">
                      {group.topic} (5 papers × 10 Qs)
                    </h2>
                  </div>
                  {platformSettings.allowAiGeneration && (
                    <button
                      type="button"
                      onClick={() => openAIForTopic(group.subject, group.topic)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      More from AI (PYQs)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {group.papers.map((entry) => {
                    const mine = attemptsByTest[entry.id]?.[user.uid];
                    const submitted = Boolean(mine?.submitted) || isMemberAttempted(entry.id, user.uid);
                    const someoneAttempted = getAttemptedMemberIds(entry.id).length > 0;
                    const paused = pausedAttempts[entry.id];
                    const fullTitle = `${entry.exam} ${entry.subject}: ${entry.title}`;

                    return (
                      <div
                        key={entry.id}
                        className="border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between gap-3 bg-slate-50/40"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-900">
                              Paper {entry.paperNumber}
                            </p>
                            {submitted && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                Done
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                            {mine?.submitted
                              ? `${mine.score} pts · ${mine.accuracy}%`
                              : `${entry.questionCount} Qs · ${formatTimer(entry.durationSeconds)}`}
                          </p>
                          {renderMemberBadges(entry.id, fullTitle, submitted)}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {submitted ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCompareTestId(entry.id);
                                onNavigate('compare');
                              }}
                              className="flex-1 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              Results
                            </button>
                          ) : paused ? (
                            <button
                              type="button"
                              onClick={() => resumePausedExam(entry.id)}
                              className="flex-1 py-1.5 text-xs font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700 cursor-pointer"
                            >
                              Resume
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startExam(buildTopicPaper(entry))}
                              className="flex-1 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                            >
                              Start
                            </button>
                          )}
                          <AddTaskButton
                            compact
                            added={isTestInTasks(entry.id)}
                            someoneAttempted={someoneAttempted}
                            onAdd={() =>
                              proposeTask(`Finish ${fullTitle}`, entry.exam, entry.subject, {
                                id: entry.id,
                                title: fullTitle,
                              })
                            }
                            onReadd={() => readdTestAsTask(buildTopicPaper(entry))}
                            onAlreadyAdded={() =>
                              pushToast(`"${fullTitle}" is already in Tasks.`, 'info')
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: Quick Practice Builder */}
      {subTab === 'practice' && (
        <section
          aria-labelledby="practice-builder-heading"
          className="bg-white border border-slate-200 rounded-xl p-6 max-w-4xl"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h2 id="practice-builder-heading" className="text-base font-semibold text-slate-900">
                Quick Chapter Practice
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pick subject, chapter, and count. Timer sets automatically.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-700">
              <Clock className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
              Timer: {formatTimer(autoDrillSeconds)}
            </span>
          </div>

          <form onSubmit={handleLaunchDrill} className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
            <div>
              <label htmlFor="drill-subject" className="block text-xs font-medium text-slate-700 mb-1.5">
                Subject
              </label>
              <select
                id="drill-subject"
                value={drillSubject}
                onChange={(e) => {
                  setDrillSubject(e.target.value);
                  setDrillChapter('All');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {availableSubjects.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="drill-chapter" className="block text-xs font-medium text-slate-700 mb-1.5">
                Chapter
              </label>
              <select
                id="drill-chapter"
                value={drillChapter}
                onChange={(e) => setDrillChapter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {availableChapters.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="drill-count" className="block text-xs font-medium text-slate-700 mb-1.5">
                Questions
              </label>
              <select
                id="drill-count"
                value={drillCount}
                onChange={(e) => setDrillCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
              >
                {[5, 10, 15, 20, 30].map((n) => (
                  <option key={n} value={n}>{n} Qs</option>
                ))}
              </select>
            </div>

            <div className="flex items-center h-10">
              {user.examMode === 'CDS' ? (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={statementOnly}
                    onChange={(e) => setStatementOnly(e.target.checked)}
                    className="rounded border-slate-300 text-[#1D4ED8]"
                  />
                  Statement Qs only
                </label>
              ) : (
                <span className="text-xs text-slate-500">AFCAT (+3 / -1)</span>
              )}
            </div>

            <button
              type="submit"
              disabled={drillBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {drillBusy ? 'Starting...' : 'Start'}
            </button>
          </form>
        </section>
      )}

      <AITestModal
        open={showAIModal}
        defaultExam={user.examMode}
        prefill={aiPrefill}
        onClose={() => {
          setShowAIModal(false);
          setAiPrefill(null);
        }}
        onGenerated={async (paper, startNow, addAsTask) => {
          await createTestPaper(paper);
          if (addAsTask) {
            await proposeTask(`Finish ${paper.title}`, paper.exam, paper.subject, {
              id: paper.id,
              title: paper.title,
            });
          }
          if (startNow) startExam(paper);
          else setSubTab('daily');
        }}
      />
    </div>
  );
}
