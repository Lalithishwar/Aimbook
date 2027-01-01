import type {
  AnswerEntry,
  ConfidenceTag,
  ExamMode,
  MarkingScheme,
  Question,
  RoomNotification,
  RoomTask,
  TaskStatus,
  TestAttempt,
} from '../types';

export const HARD_EXIT_PHRASE = 'EXIT-SQUAD-ROOM';

export interface ExamModeMeta {
  mode: ExamMode;
  label: string;
  shortLabel: string;
  description: string;
  defaultMarking: MarkingScheme;
  minPerQuestion: number;
  sectionalCutoffPct: number | null;
  supportsBilingual: boolean;
  supportsOMR: boolean;
  totalQuestionsSummary: string;
  subjects: string[];
  chaptersBySubject: Record<string, string[]>;
}

export const EXAM_CONFIGS: Record<ExamMode, ExamModeMeta> = {
  AFCAT: {
    mode: 'AFCAT',
    label: 'AFCAT',
    shortLabel: 'AFCAT',
    description: '100 Qs · 300 Marks · 2 Hours · +3 / -1',
    defaultMarking: { correct: 3, wrong: -1 },
    minPerQuestion: 1.2,
    sectionalCutoffPct: null,
    supportsBilingual: false,
    supportsOMR: false,
    totalQuestionsSummary: '100 Qs · 300 Marks · 2 Hours',
    subjects: ['English', 'GA', 'Maths', 'Reasoning'],
    chaptersBySubject: {
      English: ['Idioms & Phrases', 'Synonyms & Antonyms', 'Error Spotting', 'Fill in the Blanks', 'Reading Comprehension'],
      GA: ['Defence & Air Force', 'Polity', 'Modern History', 'Geography', 'Sports & Awards', 'Current Affairs'],
      Maths: ['Time & Work', 'Speed, Time & Distance', 'Profit & Loss', 'Percentage', 'Ratio & Proportion', 'Simple & Compound Interest', 'Average'],
      Reasoning: ['Direction Sense', 'Series & Analogy', 'Odd One Out', 'Venn Diagrams', 'Coding & Decoding'],
    },
  },
  CDS: {
    mode: 'CDS',
    label: 'CDS',
    shortLabel: 'CDS',
    description: 'English (120 Qs) · GS (120 Qs) · Maths (100 Qs) · 20% Cutoff',
    defaultMarking: { correct: 0.83, wrong: -0.27 },
    minPerQuestion: 1.0,
    sectionalCutoffPct: 20,
    supportsBilingual: true,
    supportsOMR: true,
    totalQuestionsSummary: 'English 120 · GS 120 · Maths 100',
    subjects: ['English', 'GS', 'Maths'],
    chaptersBySubject: {
      English: ['Error Spotting', 'Synonyms & Antonyms', 'Parts of Speech', 'Sentence Ordering', 'Cloze Test', 'Idioms & Phrases'],
      GS: ['Modern History', 'Geography', 'Polity', 'Economics', 'Physics & Chemistry', 'Biology', 'Defence & Current Affairs'],
      Maths: ['Trigonometry', 'Algebra', 'Geometry', 'Mensuration', 'Number System', 'Arithmetic', 'Statistics'],
    },
  },
};

export function normalizeExamMode(raw: unknown): ExamMode {
  if (typeof raw === 'string' && raw.toUpperCase().startsWith('CDS')) return 'CDS';
  return 'AFCAT';
}

export function getMarkingForTest(exam: ExamMode, subject: string): MarkingScheme {
  if (exam === 'AFCAT') {
    return { correct: 3, wrong: -1 };
  }
  if (subject.toLowerCase().includes('math')) {
    return { correct: 1, wrong: -0.33 };
  }
  return { correct: 0.83, wrong: -0.27 };
}

export function calculateAutoDurationSeconds(
  exam: ExamMode,
  questionCount: number,
  subject = '',
): number {
  const safeCount = Math.max(1, Math.round(questionCount));
  let minPerQ = 1.2;
  if (exam === 'CDS') {
    minPerQ = subject.toLowerCase().includes('math') ? 1.2 : 1.0;
  }
  return Math.max(60, Math.round(safeCount * minPerQ * 60));
}

export function roundScore(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatTimer(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export interface GuessROIBucket {
  tag: ConfidenceTag;
  label: string;
  attempted: number;
  correct: number;
  wrong: number;
  accuracy: number;
  netMarks: number;
}

export interface ScoredSummary {
  score: number;
  maxScore: number;
  percentage: number;
  accuracy: number;
  correctCount: number;
  wrongCount: number;
  unattemptedCount: number;
  cutoffPassed: boolean | null;
  cutoffTargetMarks: number | null;
  guessROI: GuessROIBucket[];
  timeSinkIndices: number[];
}

export function scoreAttempt(
  questions: Question[],
  answers: Record<number, AnswerEntry>,
  marking: MarkingScheme,
  exam: ExamMode,
): ScoredSummary {
  let correctCount = 0;
  let wrongCount = 0;
  let unattemptedCount = 0;

  const targetSecPerQ = EXAM_CONFIGS[exam].minPerQuestion * 60;
  const timeSinkIndices: number[] = [];

  const buckets: Record<ConfidenceTag, { attempted: number; correct: number; wrong: number }> = {
    S: { attempted: 0, correct: 0, wrong: 0 },
    '50': { attempted: 0, correct: 0, wrong: 0 },
    '?': { attempted: 0, correct: 0, wrong: 0 },
  };

  questions.forEach((q, idx) => {
    const entry = answers[idx];
    if (entry && entry.timeSec >= Math.max(90, targetSecPerQ * 1.8)) {
      timeSinkIndices.push(idx);
    }
    if (!entry || entry.selected === null || entry.selected === undefined) {
      unattemptedCount += 1;
      return;
    }
    const isCorrect = entry.selected === q.correctIndex;
    if (isCorrect) {
      correctCount += 1;
    } else {
      wrongCount += 1;
    }
    const tag: ConfidenceTag = entry.tag ?? 'S';
    buckets[tag].attempted += 1;
    if (isCorrect) {
      buckets[tag].correct += 1;
    } else {
      buckets[tag].wrong += 1;
    }
  });

  const attempted = correctCount + wrongCount;
  const score = roundScore(correctCount * marking.correct + wrongCount * marking.wrong);
  const maxScore = roundScore(questions.length * marking.correct);
  const percentage = maxScore > 0 ? roundScore((score / maxScore) * 100) : 0;
  const accuracy = attempted > 0 ? roundScore((correctCount / attempted) * 100) : 0;

  const cutoffPct = EXAM_CONFIGS[exam].sectionalCutoffPct;
  const cutoffTargetMarks = cutoffPct !== null ? roundScore((cutoffPct / 100) * maxScore) : null;
  const cutoffPassed = cutoffTargetMarks !== null ? score >= cutoffTargetMarks : null;

  const labels: Record<ConfidenceTag, string> = {
    S: 'Sure',
    '50': '50-50',
    '?': 'Guess',
  };

  const guessROI: GuessROIBucket[] = (['S', '50', '?'] as ConfidenceTag[]).map((tag) => {
    const b = buckets[tag];
    return {
      tag,
      label: labels[tag],
      attempted: b.attempted,
      correct: b.correct,
      wrong: b.wrong,
      accuracy: b.attempted > 0 ? roundScore((b.correct / b.attempted) * 100) : 0,
      netMarks: roundScore(b.correct * marking.correct + b.wrong * marking.wrong),
    };
  });

  return {
    score,
    maxScore,
    percentage,
    accuracy,
    correctCount,
    wrongCount,
    unattemptedCount,
    cutoffPassed,
    cutoffTargetMarks,
    guessROI,
    timeSinkIndices,
  };
}

export function evaluateTaskStatus(
  acknowledgedBy: string[],
  completedBy: Record<string, string>,
  memberIds: string[],
): TaskStatus {
  if (memberIds.length === 0) return 'PROPOSED';
  const uniqueMembers = Array.from(new Set(memberIds));
  const allCompleted = uniqueMembers.every((uid) => Boolean(completedBy[uid]));
  if (allCompleted) return 'DONE';
  const allAcknowledged = uniqueMembers.every((uid) => acknowledgedBy.includes(uid));
  if (allAcknowledged) return 'ACTIVE';
  return 'PROPOSED';
}

/** Instant shared tasks require no approval — ACTIVE immediately, DONE when everyone completes. */
export function evaluateInstantTaskStatus(
  completedBy: Record<string, string>,
  memberIds: string[],
): TaskStatus {
  if (memberIds.length === 0) return 'ACTIVE';
  const uniqueMembers = Array.from(new Set(memberIds));
  const allCompleted = uniqueMembers.every((uid) => Boolean(completedBy[uid]));
  return allCompleted ? 'DONE' : 'ACTIVE';
}

export const DEFAULT_TASK_DEADLINE_TIME = '22:30';
export const MAX_TASK_DEADLINE_TIME = '23:30';

/** Normalizes HH:MM deadline input: defaults to 22:30 if empty/invalid, and caps at 23:30. */
export function normalizeDeadlineTime(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return DEFAULT_TASK_DEADLINE_TIME;
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!match) return DEFAULT_TASK_DEADLINE_TIME;
  let hours = Number(match[1]);
  let minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return DEFAULT_TASK_DEADLINE_TIME;
  }
  if (hours === 23 && minutes > 30) {
    hours = 23;
    minutes = 30;
  }
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** Extracts local HH:MM label from an ISO deadline timestamp (defaults to 22:30). */
export function extractDeadlineTimeLabel(deadlineAt?: string | null): string {
  if (!deadlineAt) return DEFAULT_TASK_DEADLINE_TIME;
  const d = new Date(deadlineAt);
  if (Number.isNaN(d.getTime())) return DEFAULT_TASK_DEADLINE_TIME;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Returns local deadline ISO timestamp for dateKey and timeHHMM (default 22:30, max 23:30). */
export function getDailyDeadlineIso(dateKey?: string, timeHHMM?: string | null): string {
  const safeTime = normalizeDeadlineTime(timeHHMM);
  const [hStr, mStr] = safeTime.split(':');
  const hours = Number(hStr);
  const minutes = Number(mStr);
  const base = dateKey ? new Date(`${dateKey}T${safeTime}:00`) : new Date();
  if (!dateKey) {
    base.setHours(hours, minutes, 0, 0);
  }
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setHours(hours, minutes, 0, 0);
    return fallback.toISOString();
  }
  return base.toISOString();
}

/** Finds the latest task deadline HH:MM for the given dateKey (defaults to 22:30 if no tasks). */
export function getLatestDayEndTime(tasks: RoomTask[], dateKey: string): string {
  const todayTasks = tasks.filter((t) => t.dateKey === dateKey);
  if (todayTasks.length === 0) return DEFAULT_TASK_DEADLINE_TIME;
  let latest = '';
  for (const t of todayTasks) {
    const label = normalizeDeadlineTime(extractDeadlineTimeLabel(t.deadlineAt));
    if (!latest || label > latest) {
      latest = label;
    }
  }
  return latest || DEFAULT_TASK_DEADLINE_TIME;
}

export function formatCountdown(remainingMs: number, deadlineLabel: string = DEFAULT_TASK_DEADLINE_TIME): string {
  if (remainingMs <= 0) return `Deadline passed (${deadlineLabel})`;
  const totalSec = Math.floor(remainingMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s left`;
}

export function isTaskIncomplete(
  task: RoomTask,
  memberIds: string[],
  nowMs: number = Date.now(),
): boolean {
  if (task.status === 'DONE') return false;
  const uniqueMembers = Array.from(new Set(memberIds));
  if (uniqueMembers.length > 0 && uniqueMembers.every((uid) => Boolean(task.completedBy[uid]))) {
    return false;
  }
  const deadlineIso = task.deadlineAt || getDailyDeadlineIso(task.dateKey);
  const deadlineMs = new Date(deadlineIso).getTime();
  return !Number.isNaN(deadlineMs) && nowMs > deadlineMs;
}

export function canRemoveIncompleteTask(task: RoomTask, memberIds: string[]): boolean {
  if (memberIds.length === 0) return false;
  const requests = new Set(task.removalRequests || []);
  return Array.from(new Set(memberIds)).every((uid) => requests.has(uid));
}

export function canCompleteTask(task: RoomTask, memberIds: string[]): boolean {
  return task.status === 'ACTIVE' && memberIds.every((uid) => task.acknowledgedBy.includes(uid));
}

export function normalizeTaskTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Finds whether a candidate task already exists in the room:
 * - Linked tests can only appear ONCE per room (prevents spam duplicates).
 * - Manual tasks cannot share the exact same normalized title on the same dateKey.
 */
export function findDuplicateTask(
  tasks: RoomTask[],
  candidate: { title: string; dateKey: string; linkedTestId?: string | null },
): RoomTask | undefined {
  if (candidate.linkedTestId) {
    return tasks.find((t) => t.linkedTestId === candidate.linkedTestId);
  }
  const norm = normalizeTaskTitle(candidate.title);
  if (!norm) return undefined;
  return tasks.find(
    (t) => !t.linkedTestId && t.dateKey === candidate.dateKey && normalizeTaskTitle(t.title) === norm,
  );
}

export function isTestLinkedInTasks(tasks: RoomTask[], testId: string): boolean {
  return tasks.some((t) => t.linkedTestId === testId);
}

/**
 * Removes duplicate tasks (keeping the task with the most completion progress / earliest creation).
 */
export function deduplicateTasks(tasks: RoomTask[]): RoomTask[] {
  const bestByKey = new Map<string, RoomTask>();
  for (const task of tasks) {
    const key = task.linkedTestId
      ? `linked::${task.linkedTestId}`
      : `manual::${task.dateKey}::${normalizeTaskTitle(task.title)}`;
    const prev = bestByKey.get(key);
    if (!prev) {
      bestByKey.set(key, task);
      continue;
    }
    const prevScore = Object.keys(prev.completedBy || {}).length + (prev.status === 'DONE' ? 10 : 0);
    const currScore = Object.keys(task.completedBy || {}).length + (task.status === 'DONE' ? 10 : 0);
    if (currScore > prevScore) {
      bestByKey.set(key, task);
    }
  }
  return Array.from(bestByKey.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface HeadToHeadSummary {
  sharedCorrect: number[];
  mySoloWins: number[];
  friendSoloWins: number[];
  sharedMistakes: number[];
  bothSkipped: number[];
  scoreDelta: number;
  accuracyDelta: number;
  timeDeltaSec: number;
}

export function computeHeadToHead(
  questions: Question[],
  myAttempt: TestAttempt,
  friendAttempt: TestAttempt,
): HeadToHeadSummary {
  const sharedCorrect: number[] = [];
  const mySoloWins: number[] = [];
  const friendSoloWins: number[] = [];
  const sharedMistakes: number[] = [];
  const bothSkipped: number[] = [];

  questions.forEach((q, idx) => {
    const mine = myAttempt.answers[idx]?.selected ?? null;
    const theirs = friendAttempt.answers[idx]?.selected ?? null;
    const myRight = mine === q.correctIndex;
    const theirRight = theirs === q.correctIndex;

    if (mine === null && theirs === null) {
      bothSkipped.push(idx);
    } else if (myRight && theirRight) {
      sharedCorrect.push(idx);
    } else if (myRight && !theirRight) {
      mySoloWins.push(idx);
    } else if (!myRight && theirRight) {
      friendSoloWins.push(idx);
    } else {
      sharedMistakes.push(idx);
    }
  });

  return {
    sharedCorrect,
    mySoloWins,
    friendSoloWins,
    sharedMistakes,
    bothSkipped,
    scoreDelta: roundScore(myAttempt.score - friendAttempt.score),
    accuracyDelta: roundScore(myAttempt.accuracy - friendAttempt.accuracy),
    timeDeltaSec: myAttempt.timeTakenSeconds - friendAttempt.timeTakenSeconds,
  };
}

export function generateInviteCode(seed?: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let value = seed !== undefined ? Math.abs(seed) : Math.floor(Math.random() * 1_000_000_000);
  const pick = () => {
    const idx = value % alphabet.length;
    value = Math.floor(value / alphabet.length) || Math.floor(Math.random() * 99999 + 17);
    return alphabet[idx];
  };
  return `${pick()}${pick()}${pick()}-${pick()}${pick()}${pick()}`;
}

export function validateHardExitPhrase(input: string): boolean {
  return input.trim() === HARD_EXIT_PHRASE;
}

export function getPaletteState(
  entry: AnswerEntry | undefined,
): 'not_visited' | 'not_answered' | 'answered' | 'marked' | 'answered_marked' {
  if (!entry || !entry.visited) return 'not_visited';
  const hasAnswer = entry.selected !== null && entry.selected !== undefined;
  if (entry.markedForReview && hasAnswer) return 'answered_marked';
  if (entry.markedForReview) return 'marked';
  if (hasAnswer) return 'answered';
  return 'not_answered';
}

export function getTodayDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Strips trailing " (Reattempt #N)" suffix so repeated copies stay clean (e.g., #2 -> #3). */
export function stripReattemptSuffix(title: string): string {
  return title.trim().replace(/\s*\(Reattempt\s*#\d+\)\s*$/i, '').trim();
}

/** Parses the quoted test/task title from a COMPLETION notification message. */
export function parseCompletionTestTitle(message: string): string | null {
  if (!message || typeof message !== 'string') return null;
  const match = /\bfinished\s+"([^"]+)"/i.exec(message);
  return match ? match[1].trim() : null;
}

/** Computes the next clean Firestore-safe ID and "(Reattempt #N)" title for a re-added test copy. */
export function getNextReattemptInfo(
  baseId: string,
  baseTitle: string,
  existingTests: Array<{ id: string; title: string }>,
  existingTasks: RoomTask[],
): { id: string; title: string; attemptNumber: number } {
  const cleanTitle = (stripReattemptSuffix(baseTitle) || 'Squad Test').slice(0, 140);
  const rawRoot = baseId
    .trim()
    .replace(/-re-\d+$/i, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-');
  const safeRoot = (rawRoot || 'test').slice(0, 110);

  let maxNum = 1;
  const escapedRoot = safeRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const idPattern = new RegExp(`^${escapedRoot}-re-(\\d+)$`, 'i');
  const cleanTitleLower = cleanTitle.toLowerCase();

  const inspectItem = (id?: string | null, title?: string | null) => {
    if (id) {
      const m = idPattern.exec(id);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    if (title) {
      const trimmed = title.trim();
      const baseMatch = stripReattemptSuffix(trimmed).toLowerCase();
      if (baseMatch === cleanTitleLower) {
        const numMatch = /\(Reattempt\s*#(\d+)\)\s*$/i.exec(trimmed);
        if (numMatch) {
          const n = Number(numMatch[1]);
          if (Number.isFinite(n) && n > maxNum) maxNum = n;
        }
      }
    }
  };

  for (const t of existingTests) {
    inspectItem(t.id, t.title);
  }
  for (const task of existingTasks) {
    inspectItem(task.linkedTestId, task.linkedTestTitle);
  }

  const attemptNumber = maxNum + 1;
  const id = `${safeRoot}-re-${attemptNumber}`;
  const suffix = ` (Reattempt #${attemptNumber})`;
  const title = `${cleanTitle.slice(0, 160 - suffix.length)}${suffix}`;
  return { id, title, attemptNumber };
}

/** Validates an external URL and permits only http: or https: schemes. */
export function getSafeExternalUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Extracts an 11-character YouTube video ID from watch, youtu.be, shorts, embed, or live URLs. */
export function extractYouTubeVideoId(raw?: string | null): string | null {
  const safe = getSafeExternalUrl(raw);
  if (!safe) return null;
  try {
    const url = new URL(safe);
    const host = url.hostname.replace(/^(www\.|m\.|music\.)/i, '').toLowerCase();
    const idRegex = /^[a-zA-Z0-9_-]{11}$/;

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] || '';
      return idRegex.test(seg) ? seg : null;
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const vParam = url.searchParams.get('v');
      if (vParam && idRegex.test(vParam)) return vParam;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0].toLowerCase())) {
        return idRegex.test(parts[1]) ? parts[1] : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Returns a reliable YouTube thumbnail URL for YouTube links, or null for other hosts. */
export function getYouTubeThumbnailUrl(raw?: string | null): string | null {
  const id = extractYouTubeVideoId(raw);
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
}

/** Returns a clean user-facing host label for a video link. */
export function getVideoHostLabel(raw?: string | null): string {
  const safe = getSafeExternalUrl(raw);
  if (!safe) return 'Video';
  if (extractYouTubeVideoId(safe)) return 'YouTube';
  try {
    const host = new URL(safe).hostname.replace(/^www\./i, '');
    return host || 'Video';
  } catch {
    return 'Video';
  }
}

/** Returns a friendly label for a test's origin inside Daily Tests. */
export function getTestSourceLabel(source: string): string {
  switch (source) {
    case 'FULL_MOCK':
      return 'Full Mock';
    case 'PYQ':
      return 'PYQ / Topic';
    case 'CHAPTER_DRILL':
      return 'Practice';
    case 'DAILY_AI':
      return 'AI Test';
    case 'ADMIN':
      return 'Admin';
    default:
      return 'Test';
  }
}

/**
 * Collapses repeated identical room updates (such as tick/untick/re-tick completion spam),
 * keeping the newest entry for each unique event.
 */
export function deduplicateNotifications(list: RoomNotification[]): RoomNotification[] {
  const sorted = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const result: RoomNotification[] = [];
  const seenExact = new Set<string>();
  const lastNudgeTs = new Map<string, number>();

  for (const item of sorted) {
    const normMsg = (item.message || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const baseKey = `${item.type}::${item.fromUid}::${item.toUid || ''}::${normMsg}`;
    if (item.type === 'NUDGE') {
      const ts = new Date(item.createdAt).getTime();
      const prevTs = lastNudgeTs.get(baseKey);
      if (
        Number.isFinite(ts) &&
        prevTs !== undefined &&
        Math.abs(prevTs - ts) < 60_000
      ) {
        continue;
      }
      if (Number.isFinite(ts)) lastNudgeTs.set(baseKey, ts);
      result.push(item);
      continue;
    }

    if (seenExact.has(baseKey)) continue;
    seenExact.add(baseKey);
    result.push(item);
  }

  return result;
}

/** Formats an update ISO timestamp as a short readable label (e.g., "5m ago", "Today, 3:35 PM", "29 Dec"). */
export function formatUpdateTimestamp(iso?: string | null, nowMs: number = Date.now()): string {
  if (!iso) return '';
  const date = new Date(iso);
  const ts = date.getTime();
  if (Number.isNaN(ts)) return '';

  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;

  const now = new Date(nowMs);
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const timeStr = date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today, ${timeStr}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return `Yesterday, ${timeStr}`;

  const dateStr = date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${dateStr}, ${timeStr}`;
}
