import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Copy,
  Flame,
  Lock,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { AITestModal } from '../components/AITestModal';
import { AvatarImage } from '../components/AvatarImage';
import { ExamModeToggle } from '../components/ExamModeToggle';
import { TaskVideoPreview } from '../components/TaskVideoPreview';
import { useAimbook } from '../context/AimbookContext';
import { buildMockPaper, buildTopicPaper, MOCK_CATALOG, TOPIC_PAPERS } from '../data/mockCatalog';
import type { NavTab, RoomTask, TaskExam, TestPaper } from '../types';
import {
  DEFAULT_TASK_DEADLINE_TIME,
  EXAM_CONFIGS,
  extractDeadlineTimeLabel,
  formatCountdown,
  formatTimer,
  formatUpdateTimestamp,
  getDailyDeadlineIso,
  getLatestDayEndTime,
  getSafeExternalUrl,
  getTodayDateKey,
  isTaskIncomplete,
  MAX_TASK_DEADLINE_TIME,
  normalizeDeadlineTime,
} from '../utils/examEngine';

interface HomeProps {
  onNavigate: (tab: NavTab) => void;
}

export function Home({ onNavigate }: HomeProps) {
  const {
    user,
    room,
    tasks,
    tests,
    announcements,
    attemptsByTest,
    notifications,
    pausedAttempts,
    platformSettings,
    setExamMode,
    proposeTask,
    isTestInTasks,
    toggleTaskComplete,
    requestRemoveTask,
    nudgeMember,
    createTestPaper,
    startExam,
    resumePausedExam,
    setSelectedCompareTestId,
    pushToast,
  } = useAimbook();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showAddTaskModal, setShowAddTaskModal] = useState(false);
  const [showAIModal, setShowAIModal] = useState(false);
  const [title, setTitle] = useState('');
  const [taskExam, setTaskExam] = useState<TaskExam>(user?.examMode || 'AFCAT');
  const [subject, setSubject] = useState(EXAM_CONFIGS[user?.examMode || 'AFCAT'].subjects[0]);
  const [linkedTestId, setLinkedTestId] = useState('');
  const [deadlineTime, setDeadlineTime] = useState(DEFAULT_TASK_DEADLINE_TIME);
  const [taskKind, setTaskKind] = useState<'normal' | 'video'>('normal');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoCaption, setVideoCaption] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittingTask, setSubmittingTask] = useState(false);
  const [doneVisibleCount, setDoneVisibleCount] = useState(10);
  const [updatesVisibleCount, setUpdatesVisibleCount] = useState(8);
  const submittingTaskRef = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!user || !room) return null;

  const firstNameOf = (uid: string) => room.members[uid]?.name?.split(' ')[0] || 'Member';
  const modeMeta = EXAM_CONFIGS[user.examMode];
  const buddies = room.memberIds.filter((id) => id !== user.uid);

  const incompleteTasks = tasks.filter((t) => isTaskIncomplete(t, room.memberIds, nowMs));
  const incompleteIds = new Set(incompleteTasks.map((t) => t.id));
  const activeTasks = tasks.filter((t) => t.status !== 'DONE' && !incompleteIds.has(t.id));
  const doneTasks = [...tasks.filter((t) => t.status === 'DONE')].sort((a, b) => {
    const latestOf = (t: RoomTask) => {
      const doneTimes = Object.values(t.completedBy || {}).filter(Boolean).sort();
      return doneTimes[doneTimes.length - 1] || t.createdAt || '';
    };
    return latestOf(b).localeCompare(latestOf(a));
  });
  const visibleDoneTasks = doneTasks.slice(0, doneVisibleCount);
  const remainingDoneCount = Math.max(0, doneTasks.length - visibleDoneTasks.length);

  const pausedList = Object.values(pausedAttempts);

  const isSoloRoom = room.memberIds.length <= 1;
  const todayKey = getTodayDateKey(new Date(nowMs));
  const dayEndTime = getLatestDayEndTime(tasks, todayKey);
  const visibleAnnouncements = announcements.filter(
    (a) => a.active && (a.exam === 'BOTH' || a.exam === user.examMode),
  );

  const resolveLinkedPaper = (testId: string): TestPaper | null => {
    const inTests = tests.find((t) => t.id === testId);
    if (inTests) return inTests;
    const inMocks = MOCK_CATALOG.find((m) => m.id === testId);
    if (inMocks) return buildMockPaper(inMocks);
    const inTopics = TOPIC_PAPERS.find((p) => p.id === testId);
    if (inTopics) return buildTopicPaper(inTopics);
    return null;
  };

  const openTaskResults = (testId: string) => {
    setSelectedCompareTestId(testId);
    onNavigate('compare');
  };

  const formatTaskDate = (dateKey?: string): string => {
    if (!dateKey) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
    if (!m) return dateKey;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (Number.isNaN(d.getTime())) return dateKey;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const readyTestCandidateIds = new Set<string>([
    ...tests.map((t) => t.id),
    ...tasks.map((t) => t.linkedTestId).filter((id): id is string => Boolean(id)),
    ...Object.keys(attemptsByTest),
  ]);
  let readyTest: { id: string; title: string; count: number } | null = null;
  for (const tid of readyTestCandidateIds) {
    const map = attemptsByTest[tid] || {};
    const finishedBuddies = buddies.filter((b) => map[b]?.submitted).length;
    if (map[user.uid]?.submitted && finishedBuddies > 0) {
      const resolved = resolveLinkedPaper(tid);
      if (resolved) {
        readyTest = { id: resolved.id, title: resolved.title, count: finishedBuddies + 1 };
        break;
      }
    }
  }

  const handleLaunchLinkedTask = (task: RoomTask) => {
    if (!task.linkedTestId) return;
    if (pausedAttempts[task.linkedTestId]) {
      resumePausedExam(task.linkedTestId);
      return;
    }
    const paper = resolveLinkedPaper(task.linkedTestId);
    if (paper) {
      startExam(paper);
    } else {
      pushToast('Linked test is no longer available.', 'warning');
    }
  };

  const handleCopyInvite = () => {
    navigator.clipboard?.writeText(room.inviteCode).catch(() => {});
    pushToast(`Copied code ${room.inviteCode}`, 'success');
  };

  const openAddTaskModal = (initialKind: 'normal' | 'video' = 'normal') => {
    setTaskExam(user.examMode);
    setSubject(EXAM_CONFIGS[user.examMode].subjects[0]);
    setTitle('');
    setLinkedTestId('');
    setDeadlineTime(DEFAULT_TASK_DEADLINE_TIME);
    setTaskKind(initialKind);
    setVideoUrl('');
    setVideoCaption('');
    setNotes('');
    setFormError(null);
    setShowAddTaskModal(true);
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingTaskRef.current || submittingTask) return;
    if (title.trim().length < 3) {
      setFormError('Write a short task name (at least 3 characters).');
      return;
    }
    const trimmedVideoUrl = videoUrl.trim();
    if (taskKind === 'video' && !trimmedVideoUrl) {
      setFormError('Paste a YouTube or video link for this video task.');
      return;
    }
    if (trimmedVideoUrl && !getSafeExternalUrl(trimmedVideoUrl)) {
      setFormError('Enter a valid video link (e.g., https://youtu.be/...).');
      return;
    }
    const chosenDeadline = normalizeDeadlineTime(deadlineTime);
    let linkedTest: { id: string; title: string } | null = null;
    if (linkedTestId) {
      const p = resolveLinkedPaper(linkedTestId);
      if (p) linkedTest = { id: p.id, title: p.title };
    }
    submittingTaskRef.current = true;
    setSubmittingTask(true);
    setFormError(null);
    try {
      const ok = await proposeTask(title, taskExam, subject, linkedTest, chosenDeadline, {
        videoUrl: trimmedVideoUrl || null,
        videoCaption: videoCaption.trim() || null,
        notes: notes.trim() || null,
      });
      if (ok) {
        setTitle('');
        setLinkedTestId('');
        setDeadlineTime(DEFAULT_TASK_DEADLINE_TIME);
        setTaskKind('normal');
        setVideoUrl('');
        setVideoCaption('');
        setNotes('');
        setFormError(null);
        setShowAddTaskModal(false);
      }
    } finally {
      submittingTaskRef.current = false;
      setSubmittingTask(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{room.name}</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={handleCopyInvite}
              className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-700 hover:text-[#1D4ED8] cursor-pointer"
              aria-label={`Copy room code ${room.inviteCode}`}
            >
              {room.inviteCode}
              <Copy className="w-3 h-3" aria-hidden="true" />
            </button>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-slate-700">
              <Flame className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
              <span className="font-mono tabular-nums font-medium">{room.sharedStreak}</span> day streak
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Today
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {modeMeta.description} · Day ends at <span className="font-mono font-medium text-slate-800">{dayEndTime}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <ExamModeToggle value={user.examMode} onChange={(m) => void setExamMode(m)} />
          <button
            type="button"
            onClick={() => openAddTaskModal('normal')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add Task
          </button>
        </div>
      </section>

      {/* Paused Tests Banner */}
      {pausedList.length > 0 && (
        <section aria-labelledby="paused-tests-heading" className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-900">
            <Pause className="w-4 h-4 text-amber-700" aria-hidden="true" />
            <h2 id="paused-tests-heading" className="text-sm font-semibold">
              Paused Tests ({pausedList.length})
            </h2>
          </div>
          <div className="divide-y divide-amber-200/70">
            {pausedList.map((p) => (
              <div key={p.testId} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{p.paper.title}</p>
                  <p className="text-xs text-amber-800 font-mono tabular-nums mt-0.5">
                    {formatTimer(p.remainingSec)} left · Q{p.currentIdx + 1} of {p.paper.questions.length}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => resumePausedExam(p.testId)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                >
                  <Play className="w-3 h-3" aria-hidden="true" />
                  Resume
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Quick Shortcuts */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('mocks')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4 hover:border-[#1D4ED8] transition-colors cursor-pointer"
        >
          <div>
            <p className="text-sm font-semibold text-slate-900">Full Mocks (120)</p>
            <p className="text-xs text-slate-500 mt-1">
              30 AFCAT · 30 CDS English · 30 CDS Maths · 30 CDS GS
            </p>
          </div>
          <ClipboardList className="w-5 h-5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
        </button>

        {platformSettings.allowAiGeneration && (
          <button
            type="button"
            onClick={() => setShowAIModal(true)}
            className="text-left bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4 hover:border-[#1D4ED8] transition-colors cursor-pointer"
          >
            <div>
              <p className="text-sm font-semibold text-slate-900">Create AI Test (PYQs)</p>
              <p className="text-xs text-slate-500 mt-1">
                Pick a topic, chapter, or PYQs and add straight to Daily Tests
              </p>
            </div>
            <Sparkles className="w-5 h-5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
          </button>
        )}
      </section>

      {/* Announcement Banners (filtered by exam mode; stays hidden forever when admin hides) */}
      {visibleAnnouncements.length > 0 && (
        <div className="space-y-2.5">
          {visibleAnnouncements.map((ann) => (
            <div
              key={ann.id}
              className="bg-blue-50/70 border border-blue-200 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
            >
              <div>
                <p className="text-xs font-semibold text-blue-900">{ann.title}</p>
                <p className="text-sm text-blue-800/90 mt-0.5">{ann.message}</p>
              </div>
              <span className="text-xs font-medium text-blue-700 whitespace-nowrap">
                {ann.exam === 'BOTH' ? 'AFCAT & CDS' : ann.exam}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-8">
          {/* Today's Active Tasks (Instant, no approval needed) */}
          <section aria-labelledby="active-heading">
            <div className="flex items-center justify-between mb-3">
              <h2 id="active-heading" className="text-base font-semibold text-slate-900">
                Today’s Tasks ({activeTasks.length})
              </h2>
              <span className="text-xs text-slate-500">Shared instantly · Day ends {dayEndTime}</span>
            </div>

            {activeTasks.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                <p className="text-sm text-slate-600">No active tasks right now. Add a task for your Squad.</p>
                <button
                  type="button"
                  onClick={() => openAddTaskModal('normal')}
                  className="mt-4 px-4 py-2 text-sm font-medium text-[#1D4ED8] border border-blue-200 rounded-lg hover:bg-blue-50 cursor-pointer"
                >
                  Add First Task
                </button>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {activeTasks.map((task) => {
                  const iDone = Boolean(task.completedBy[user.uid]);
                  const isTestLinked = Boolean(task.linkedTestId);
                  const deadlineIso = task.deadlineAt || getDailyDeadlineIso(task.dateKey);
                  const deadlineLabel = extractDeadlineTimeLabel(deadlineIso);
                  const deadlineMs = new Date(deadlineIso).getTime();
                  const remainingMs = deadlineMs - nowMs;
                  const isUrgent = remainingMs > 0 && remainingMs < 30 * 60 * 1000;
                  const isWarn = remainingMs >= 30 * 60 * 1000 && remainingMs < 2 * 60 * 60 * 1000;

                  return (
                    <div key={task.id} className="p-5 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          {isTestLinked ? (
                            <span
                              title={iDone ? 'Completed by submitting test' : 'Finish the linked test to complete'}
                              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                iDone
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-slate-100 border-slate-300 text-slate-500'
                              }`}
                            >
                              {iDone ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Lock className="w-3 h-3" aria-hidden="true" />}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void toggleTaskComplete(task.id)}
                              aria-label={iDone ? `Undo "${task.title}"` : `Mark "${task.title}" done`}
                              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                iDone
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-white border-slate-300 hover:border-[#1D4ED8]'
                              }`}
                            >
                              {iDone && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                            </button>
                          )}

                          <div className="min-w-0">
                            <p className={`text-sm font-medium ${iDone ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                              {task.title}
                            </p>
                            <p className="text-xs text-slate-500 mt-1">
                              {task.exam} · {task.subject} · Due <span className="font-mono">{deadlineLabel}</span>
                              {isTestLinked ? ' · Auto-completes after test' : ''}
                            </p>

                            {/* Live Running Countdown Timer */}
                            <p
                              className={`mt-1.5 inline-flex items-center gap-1 text-xs font-mono tabular-nums font-medium ${
                                isUrgent
                                  ? 'text-rose-700'
                                  : isWarn
                                    ? 'text-amber-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              {formatCountdown(remainingMs, deadlineLabel)}
                            </p>
                          </div>
                        </div>

                        {isTestLinked && !iDone && (
                          <button
                            type="button"
                            onClick={() => handleLaunchLinkedTask(task)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" aria-hidden="true" />
                            {task.linkedTestId && pausedAttempts[task.linkedTestId] ? 'Resume' : 'Start Test'}
                          </button>
                        )}
                        {isTestLinked && iDone && task.linkedTestId && (
                          <button
                            type="button"
                            onClick={() => openTaskResults(task.linkedTestId!)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            View Results
                            <ArrowUpRight className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {(task.videoUrl || task.notes) && (
                        <div className="pl-8 space-y-2">
                          {task.videoUrl && (
                            <TaskVideoPreview
                              videoUrl={task.videoUrl}
                              videoCaption={task.videoCaption}
                            />
                          )}
                          {task.notes && (
                            <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
                              {task.notes}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="pl-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                        {room.memberIds.map((mId) => {
                          const finished = Boolean(task.completedBy[mId]);
                          const firstName = firstNameOf(mId);
                          return (
                            <div key={mId} className="inline-flex items-center gap-2">
                              <span className={finished ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
                                {firstName}: {finished ? 'Done' : 'Pending'}
                              </span>
                              {!finished && mId !== user.uid && (
                                <button
                                  type="button"
                                  aria-label={`Remind ${firstName} about ${task.title}`}
                                  onClick={() => void nudgeMember(mId, task.title)}
                                  className="inline-flex items-center gap-1 text-[#1D4ED8] hover:text-[#1E40AF] font-medium cursor-pointer"
                                >
                                  <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                                  Remind
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Incomplete Tasks Section (Past 22:30 deadline) */}
          {incompleteTasks.length > 0 && (
            <section aria-labelledby="incomplete-heading">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 id="incomplete-heading" className="text-base font-semibold text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600" aria-hidden="true" />
                  Incomplete Tasks ({incompleteTasks.length})
                </h2>
                <span className="text-xs text-rose-700">
                  {isSoloRoom ? 'Past task deadline' : 'Needs everyone to click Remove'}
                </span>
              </div>

              <div className="bg-rose-50/60 border border-rose-200 rounded-xl divide-y divide-rose-200/70">
                {incompleteTasks.map((task) => {
                  const missedNames = room.memberIds
                    .filter((mId) => !task.completedBy[mId])
                    .map(firstNameOf);
                  const requests = task.removalRequests || [];
                  const iRequested = requests.includes(user.uid);
                  const waitingToRemove = room.memberIds
                    .filter((mId) => !requests.includes(mId))
                    .map(firstNameOf);
                  const taskDeadlineLabel = extractDeadlineTimeLabel(task.deadlineAt);

                  return (
                    <div key={task.id} className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{task.title}</p>
                        <p className="text-xs text-slate-600 mt-1">
                          {formatTaskDate(task.dateKey)} · Deadline {taskDeadlineLabel} · {task.exam} · {task.subject}
                        </p>
                        <p className="text-xs text-rose-800 font-medium mt-1.5">
                          Not completed by: {missedNames.join(', ')}
                        </p>
                        {!isSoloRoom && requests.length > 0 && (
                          <p className="text-xs text-slate-600 mt-1">
                            {requests.length}/{room.memberIds.length} agreed to remove · Waiting for {waitingToRemove.join(', ')}
                          </p>
                        )}
                        {(task.videoUrl || task.notes) && (
                          <div className="mt-2.5 space-y-2">
                            {task.videoUrl && (
                              <TaskVideoPreview
                                videoUrl={task.videoUrl}
                                videoCaption={task.videoCaption}
                                compact
                              />
                            )}
                            {task.notes && (
                              <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                                {task.notes}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {task.linkedTestId && !task.completedBy[user.uid] && (
                          <button
                            type="button"
                            onClick={() => handleLaunchLinkedTask(task)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" aria-hidden="true" />
                            {pausedAttempts[task.linkedTestId] ? 'Resume' : 'Start Test'}
                          </button>
                        )}
                        {task.linkedTestId && (
                          <button
                            type="button"
                            onClick={() => openTaskResults(task.linkedTestId!)}
                            className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                          >
                            View Results
                            <ArrowUpRight className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={iRequested}
                          onClick={() => void requestRemoveTask(task.id)}
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border shrink-0 whitespace-nowrap transition-colors ${
                            iRequested
                              ? 'bg-rose-100 border-rose-300 text-rose-800 cursor-default'
                              : 'bg-white border-rose-300 text-rose-700 hover:bg-rose-100 cursor-pointer'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {iRequested ? (isSoloRoom ? 'Removing...' : 'Waiting for Squad') : 'Remove'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Done Together / Completed (paginated 10 at a time) */}
          {doneTasks.length > 0 && (
            <section aria-labelledby="done-heading">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 id="done-heading" className="text-sm font-semibold text-slate-700">
                  {isSoloRoom ? `Completed (${doneTasks.length})` : `Done Together (${doneTasks.length})`}
                </h2>
                {doneTasks.length > 10 && (
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    Showing {visibleDoneTasks.length} of {doneTasks.length}
                  </span>
                )}
              </div>
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {visibleDoneTasks.map((task) => (
                  <div key={task.id} className="px-5 py-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-sm text-slate-800 font-medium">{task.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {formatTaskDate(task.dateKey)} · {task.exam} · {task.subject}
                          </p>
                        </div>
                      </div>
                      {task.linkedTestId && (
                        <button
                          type="button"
                          onClick={() => openTaskResults(task.linkedTestId!)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          View Results
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {(task.videoUrl || task.notes) && (
                      <div className="pl-6 space-y-2">
                        {task.videoUrl && (
                          <TaskVideoPreview
                            videoUrl={task.videoUrl}
                            videoCaption={task.videoCaption}
                            compact
                          />
                        )}
                        {task.notes && (
                          <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                            {task.notes}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {(remainingDoneCount > 0 || doneVisibleCount > 10) && (
                  <div className="px-5 py-3 flex flex-wrap items-center justify-center gap-3 bg-slate-50/50 rounded-b-xl">
                    {remainingDoneCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setDoneVisibleCount((c) => c + 10)}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <ChevronDown className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                        Show {Math.min(10, remainingDoneCount)} more ({remainingDoneCount} remaining)
                      </button>
                    )}
                    {doneVisibleCount > 10 && (
                      <button
                        type="button"
                        onClick={() => setDoneVisibleCount(10)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        Show less
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right Sidebar */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Squad ({room.memberIds.length})
            </h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {room.memberIds.map((mId) => {
                const member = room.members[mId];
                const isMe = mId === user.uid;
                return (
                  <li key={mId} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarImage
                        src={member?.photoURL}
                        name={member?.name || 'Squad member'}
                        className="w-9 h-9 border border-slate-200"
                        textClassName="text-xs"
                      />
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {member?.name} {isMe ? '(You)' : ''}
                      </p>
                    </div>
                    {!isMe && (
                      <button
                        type="button"
                        onClick={() => void nudgeMember(mId, 'today’s tasks')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0"
                      >
                        <Bell className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                        Remind
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {readyTest && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-emerald-700">Ready to Compare</p>
              <h3 className="mt-1 text-sm font-semibold text-slate-900">{readyTest.title}</h3>
              <p className="mt-2 text-xs text-slate-600">
                Squad scores are unlocked ({readyTest.count} of {room.memberIds.length} submitted). See who got what right and share tips.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCompareTestId(readyTest.id);
                  onNavigate('compare');
                }}
                className="mt-4 w-full py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Open Results
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                Updates {notifications.length > 0 ? `(${notifications.length})` : ''}
              </h2>
              {notifications.length > 8 && (
                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {Math.min(updatesVisibleCount, notifications.length)}/{notifications.length}
                </span>
              )}
            </div>
            {notifications.length === 0 ? (
              <p className="text-xs text-slate-500 mt-3">No new updates yet.</p>
            ) : (
              <>
                <ul className="mt-3 space-y-3">
                  {notifications.slice(0, updatesVisibleCount).map((n) => {
                    const timeLabel = formatUpdateTimestamp(n.createdAt, nowMs);
                    return (
                      <li key={n.id} className="text-xs text-slate-600 leading-relaxed">
                        <div>
                          <span className="font-medium text-slate-900">
                            {n.type === 'NUDGE'
                              ? 'Reminder'
                              : n.type === 'COMPLETION'
                                ? 'Done'
                                : n.type === 'TEST_PUBLISHED'
                                  ? 'New Test'
                                  : 'Task'}
                          </span>{' '}
                          · {n.message}
                        </div>
                        {timeLabel && (
                          <p className="text-[11px] text-slate-400 mt-0.5">{timeLabel}</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {(notifications.length > updatesVisibleCount || updatesVisibleCount > 8) && (
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-center gap-3">
                    {notifications.length > updatesVisibleCount && (
                      <button
                        type="button"
                        onClick={() => setUpdatesVisibleCount((c) => c + 10)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer"
                      >
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        Show more ({notifications.length - updatesVisibleCount} older)
                      </button>
                    )}
                    {updatesVisibleCount > 8 && (
                      <button
                        type="button"
                        onClick={() => setUpdatesVisibleCount(8)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        Show less
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Add Task Modal */}
      {showAddTaskModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-task-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-6 animate-fade-in">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h3 id="add-task-title" className="text-base font-semibold text-slate-900">
                  Add Daily Task
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Appears immediately for everyone · Default {DEFAULT_TASK_DEADLINE_TIME}, max {MAX_TASK_DEADLINE_TIME}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Add Task"
                onClick={() => setShowAddTaskModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddTask} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTaskKind('normal')}
                  className={`py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    taskKind === 'normal'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Task / Test
                </button>
                <button
                  type="button"
                  onClick={() => setTaskKind('video')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    taskKind === 'video'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Video className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                  Watch a Video
                </button>
              </div>

              <div>
                <label htmlFor="task-title" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Task name
                </label>
                <input
                  id="task-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    taskKind === 'video'
                      ? 'e.g., Watch Trigonometry Revision Class'
                      : 'e.g., Maths: Trigonometry — 25 Qs'
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="task-exam" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Exam
                  </label>
                  <select
                    id="task-exam"
                    value={taskExam}
                    onChange={(e) => {
                      const nextExam = e.target.value as TaskExam;
                      setTaskExam(nextExam);
                      setSubject(
                        nextExam === 'BOTH'
                          ? 'Mixed Subjects'
                          : EXAM_CONFIGS[nextExam].subjects[0],
                      );
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="AFCAT">AFCAT</option>
                    <option value="CDS">CDS</option>
                    <option value="BOTH">Both</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="task-subject" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Subject
                  </label>
                  <input
                    id="task-subject"
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="task-deadline" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Deadline time <span className="text-slate-400 font-normal">(optional · max {MAX_TASK_DEADLINE_TIME})</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="task-deadline"
                    type="time"
                    max={MAX_TASK_DEADLINE_TIME}
                    value={deadlineTime}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        setDeadlineTime('');
                        return;
                      }
                      setDeadlineTime(val > MAX_TASK_DEADLINE_TIME ? MAX_TASK_DEADLINE_TIME : val);
                    }}
                    className="flex-1 min-w-[130px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                  />
                  {(['22:30', '23:00', '23:30'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDeadlineTime(preset)}
                      className={`px-2.5 py-2 text-xs font-mono rounded-lg border cursor-pointer transition-colors ${
                        normalizeDeadlineTime(deadlineTime) === preset
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Leave empty for {DEFAULT_TASK_DEADLINE_TIME}. Today&apos;s day-end follows the latest task deadline.
                </p>
              </div>
              <div>
                <label htmlFor="task-link-test" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Link a Test / Mock (optional)
                </label>
                <select
                  id="task-link-test"
                  value={linkedTestId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setLinkedTestId(id);
                    if (id && !title.trim()) {
                      const found = resolveLinkedPaper(id);
                      if (found) setTitle(`Finish ${found.title}`);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">No linked test (manual check)</option>
                  <optgroup label="Daily & Shared Tests">
                    {tests.map((t) => {
                      const already = isTestInTasks(t.id);
                      return (
                        <option key={t.id} value={t.id} disabled={already}>
                          {t.title}
                          {already ? ' (Already added)' : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                  <optgroup label="AFCAT Full Mocks (30)">
                    {MOCK_CATALOG.filter((m) => m.track === 'AFCAT').map((m) => {
                      const already = isTestInTasks(m.id);
                      return (
                        <option key={m.id} value={m.id} disabled={already}>
                          {m.title}
                          {already ? ' (Already added)' : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                  <optgroup label="CDS Full Mocks (90)">
                    {MOCK_CATALOG.filter((m) => m.track !== 'AFCAT').map((m) => {
                      const already = isTestInTasks(m.id);
                      return (
                        <option key={m.id} value={m.id} disabled={already}>
                          {m.title}
                          {already ? ' (Already added)' : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                  <optgroup label="Topic Papers">
                    {TOPIC_PAPERS.filter((p) => taskExam === 'BOTH' || p.exam === taskExam).map((p) => {
                      const already = isTestInTasks(p.id);
                      return (
                        <option key={p.id} value={p.id} disabled={already}>
                          {p.exam} {p.subject}: {p.title}
                          {already ? ' (Already added)' : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                </select>
                {linkedTestId && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    This task unlocks Done automatically only after attending &amp; submitting the test.
                  </p>
                )}
              </div>

              {/* Video Link + Caption + Notes */}
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div>
                  <label htmlFor="task-video-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Video link {taskKind === 'video' ? <span className="text-rose-600">*</span> : <span className="text-slate-400 font-normal">(optional · YouTube or any https link)</span>}
                  </label>
                  <input
                    id="task-video-url"
                    type="text"
                    inputMode="url"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://youtu.be/... or https://youtube.com/watch?v=..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
                  />
                </div>

                {videoUrl.trim() && (
                  <>
                    <div>
                      <label htmlFor="task-video-caption" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Video note / timestamp <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        id="task-video-caption"
                        type="text"
                        maxLength={300}
                        value={videoCaption}
                        onChange={(e) => setVideoCaption(e.target.value)}
                        placeholder="e.g., Watch whole video or Watch till 04:30"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>

                    {getSafeExternalUrl(videoUrl) ? (
                      <TaskVideoPreview
                        videoUrl={videoUrl}
                        videoCaption={videoCaption}
                        compact
                      />
                    ) : (
                      <p className="text-[11px] text-rose-600">
                        Paste a valid http:// or https:// video link to show its thumbnail preview.
                      </p>
                    )}
                  </>
                )}

                <div>
                  <label htmlFor="task-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Extra notes <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <textarea
                    id="task-notes"
                    rows={2}
                    maxLength={600}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., Make short formula notes while watching and solve 5 Qs after."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                {taskKind === 'video' && (
                  <p className="text-[11px] text-slate-500">
                    Opening the video will not auto-complete the task. Tick it manually when finished.
                  </p>
                )}
              </div>

              {formError && <p role="alert" className="text-xs text-rose-600">{formError}</p>}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddTaskModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTask}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
                >
                  {submittingTask ? 'Adding...' : 'Add Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AITestModal
        open={showAIModal}
        defaultExam={user.examMode}
        onClose={() => setShowAIModal(false)}
        onGenerated={async (paper, startNow, addAsTask) => {
          await createTestPaper(paper);
          if (addAsTask) {
            await proposeTask(`Finish ${paper.title}`, paper.exam, paper.subject, {
              id: paper.id,
              title: paper.title,
            });
          }
          if (startNow) startExam(paper);
          else if (!addAsTask) onNavigate('tests');
        }}
      />
    </div>
  );
}
