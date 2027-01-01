import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAutoDurationSeconds,
  canRemoveIncompleteTask,
  computeHeadToHead,
  deduplicateNotifications,
  deduplicateTasks,
  evaluateInstantTaskStatus,
  evaluateTaskStatus,
  extractDeadlineTimeLabel,
  extractYouTubeVideoId,
  findDuplicateTask,
  formatCountdown,
  formatTimer,
  formatUpdateTimestamp,
  getDailyDeadlineIso,
  getLatestDayEndTime,
  getMarkingForTest,
  getNextReattemptInfo,
  getPaletteState,
  getSafeExternalUrl,
  getTestSourceLabel,
  getTodayDateKey,
  getVideoHostLabel,
  getYouTubeThumbnailUrl,
  isTaskIncomplete,
  isTestLinkedInTasks,
  normalizeDeadlineTime,
  normalizeExamMode,
  parseCompletionTestTitle,
  scoreAttempt,
  stripReattemptSuffix,
  validateHardExitPhrase,
} from './examEngine';
import { buildMockPaper, buildTopicPaper, MOCK_CATALOG, TOPIC_PAPERS } from '../data/mockCatalog';
import { pickBestAppUpdate } from '../config/appVersion';
import type { Question, RoomNotification, RoomTask, TestAttempt } from '../types';

const sampleQuestions: Question[] = [
  {
    id: 'q1',
    exam: 'AFCAT',
    subject: 'Maths',
    chapter: 'Time & Work',
    yearTag: 'AFCAT-2025-S1',
    isStatementBased: false,
    caQuarter: null,
    qText: 'A completes a task in 10 days, B in 15 days. Together?',
    options: ['5 days', '6 days', '7 days', '8 days'],
    correctIndex: 1,
    explanation: '1/10 + 1/15 = 1/6, so 6 days.',
  },
  {
    id: 'q2',
    exam: 'AFCAT',
    subject: 'English',
    chapter: 'Synonyms & Antonyms',
    yearTag: 'AFCAT-2025-S2',
    isStatementBased: false,
    caQuarter: null,
    qText: 'Antonym of Lucid?',
    options: ['Clear', 'Obscure', 'Bright', 'Simple'],
    correctIndex: 1,
    explanation: 'Lucid means clear; obscure is opposite.',
  },
  {
    id: 'q3',
    exam: 'CDS',
    subject: 'GS',
    chapter: 'Polity',
    yearTag: 'CDS-2025-1',
    isStatementBased: true,
    caQuarter: null,
    qText: 'Consider statement on Article 32.',
    options: ['1 only', '2 only', 'Both', 'Neither'],
    correctIndex: 2,
    explanation: 'Both statements are accurate.',
  },
];

test('marking schemes match unified AFCAT and CDS papers', () => {
  assert.deepEqual(getMarkingForTest('AFCAT', 'English'), { correct: 3, wrong: -1 });
  assert.deepEqual(getMarkingForTest('CDS', 'Maths'), { correct: 1, wrong: -0.33 });
  assert.deepEqual(getMarkingForTest('CDS', 'GS'), { correct: 0.83, wrong: -0.27 });
  assert.deepEqual(getMarkingForTest('CDS', 'English'), { correct: 0.83, wrong: -0.27 });
  assert.equal(normalizeExamMode('CDS_IMA'), 'CDS');
  assert.equal(normalizeExamMode('CDS_OTA'), 'CDS');
  assert.equal(normalizeExamMode('AFCAT'), 'AFCAT');
});

test('mock catalog contains 30 full mocks each for AFCAT, CDS English, CDS Maths, and CDS GS', () => {
  assert.equal(MOCK_CATALOG.length, 120);
  assert.equal(MOCK_CATALOG.filter((m) => m.track === 'AFCAT').length, 30);
  assert.equal(MOCK_CATALOG.filter((m) => m.track === 'CDS_ENG').length, 30);
  assert.equal(MOCK_CATALOG.filter((m) => m.track === 'CDS_MATH').length, 30);
  assert.equal(MOCK_CATALOG.filter((m) => m.track === 'CDS_GS').length, 30);

  const afcat1 = buildMockPaper(MOCK_CATALOG.find((m) => m.id === 'mock-afcat-1')!);
  assert.equal(afcat1.questions.length, 100);
  assert.equal(afcat1.durationSeconds, 7200);
  assert.deepEqual(afcat1.marking, { correct: 3, wrong: -1 });

  const cdsEng1 = buildMockPaper(MOCK_CATALOG.find((m) => m.id === 'mock-cds-eng-1')!);
  assert.equal(cdsEng1.questions.length, 120);
  assert.equal(cdsEng1.exam, 'CDS');

  const cdsMath1 = buildMockPaper(MOCK_CATALOG.find((m) => m.id === 'mock-cds-math-1')!);
  assert.equal(cdsMath1.questions.length, 100);
  assert.deepEqual(cdsMath1.marking, { correct: 1, wrong: -0.33 });

  const cdsGs1 = buildMockPaper(MOCK_CATALOG.find((m) => m.id === 'mock-cds-gs-1')!);
  assert.equal(cdsGs1.questions.length, 120);
  assert.deepEqual(cdsGs1.marking, { correct: 0.83, wrong: -0.27 });
});

test('auto-duration scales to official exam pace', () => {
  assert.equal(calculateAutoDurationSeconds('AFCAT', 100), 7200);
  assert.equal(calculateAutoDurationSeconds('AFCAT', 10), 720);
  assert.equal(calculateAutoDurationSeconds('CDS', 20, 'English'), 1200);
  assert.equal(calculateAutoDurationSeconds('CDS', 20, 'Maths'), 1440);
});

test('scoreAttempt computes AFCAT net score, accuracy, guessROI, and time sinks', () => {
  const result = scoreAttempt(
    sampleQuestions,
    {
      0: { selected: 1, timeSec: 40, tag: 'S', visited: true },
      1: { selected: 0, timeSec: 180, tag: '?', visited: true },
      2: { selected: null, timeSec: 15, visited: true },
    },
    { correct: 3, wrong: -1 },
    'AFCAT',
  );
  assert.equal(result.correctCount, 1);
  assert.equal(result.wrongCount, 1);
  assert.equal(result.unattemptedCount, 1);
  assert.equal(result.score, 2);
  assert.equal(result.accuracy, 50);
  assert.equal(result.cutoffPassed, null);
  assert.deepEqual(result.timeSinkIndices, [1]);
  assert.equal(result.guessROI.find((b) => b.tag === 'S')?.netMarks, 3);
  assert.equal(result.guessROI.find((b) => b.tag === '?')?.netMarks, -1);
});

test('scoreAttempt triggers CDS 20% sectional cutoff check accurately', () => {
  const fail = scoreAttempt(
    sampleQuestions,
    {
      0: { selected: 0, timeSec: 20, tag: '50', visited: true },
      1: { selected: 0, timeSec: 20, tag: '50', visited: true },
      2: { selected: 2, timeSec: 20, tag: 'S', visited: true },
    },
    { correct: 0.83, wrong: -0.27 },
    'CDS',
  );
  assert.equal(fail.score, 0.29);
  assert.equal(fail.cutoffPassed, false);

  const pass = scoreAttempt(
    sampleQuestions,
    {
      0: { selected: 1, timeSec: 20, tag: 'S', visited: true },
      1: { selected: 1, timeSec: 20, tag: 'S', visited: true },
    },
    { correct: 0.83, wrong: -0.27 },
    'CDS',
  );
  assert.equal(pass.cutoffPassed, true);
});

test('evaluateTaskStatus enforces consensus acknowledgement before ACTIVE and DONE', () => {
  assert.equal(evaluateTaskStatus(['u1'], {}, ['u1', 'u2']), 'PROPOSED');
  assert.equal(evaluateTaskStatus(['u1', 'u2'], {}, ['u1', 'u2']), 'ACTIVE');
  assert.equal(evaluateTaskStatus(['u1', 'u2'], { u1: '2026-12-26T00:00:00Z' }, ['u1', 'u2']), 'ACTIVE');
  assert.equal(
    evaluateTaskStatus(
      ['u1', 'u2'],
      { u1: '2026-12-26T00:00:00Z', u2: '2026-12-26T00:05:00Z' },
      ['u1', 'u2'],
    ),
    'DONE',
  );
});

test('computeHeadToHead classifies shared wins, solo wins, and shared mistakes', () => {
  const mine: TestAttempt = {
    uid: 'u1',
    submitted: true,
    score: 2,
    accuracy: 50,
    correctCount: 1,
    wrongCount: 1,
    unattemptedCount: 1,
    timeTakenSeconds: 180,
    tabSwitches: 0,
    answers: {
      0: { selected: 1, timeSec: 40 },
      1: { selected: 0, timeSec: 40 },
      2: { selected: null, timeSec: 10 },
    },
  };
  const friend: TestAttempt = {
    uid: 'u2',
    submitted: true,
    score: 5,
    accuracy: 66.67,
    correctCount: 2,
    wrongCount: 1,
    unattemptedCount: 0,
    timeTakenSeconds: 210,
    tabSwitches: 1,
    answers: {
      0: { selected: 1, timeSec: 50 },
      1: { selected: 2, timeSec: 40 },
      2: { selected: 2, timeSec: 50 },
    },
  };
  const h2h = computeHeadToHead(sampleQuestions, mine, friend);
  assert.deepEqual(h2h.sharedCorrect, [0]);
  assert.deepEqual(h2h.sharedMistakes, [1]);
  assert.deepEqual(h2h.friendSoloWins, [2]);
  assert.deepEqual(h2h.mySoloWins, []);
  assert.equal(h2h.scoreDelta, -3);
  assert.equal(h2h.timeDeltaSec, -30);
});

test('formatTimer, palette state, and hard exit phrase validation', () => {
  assert.equal(formatTimer(7200), '02:00:00');
  assert.equal(formatTimer(65), '01:05');
  assert.equal(getPaletteState(undefined), 'not_visited');
  assert.equal(getPaletteState({ visited: true, selected: null, timeSec: 0 }), 'not_answered');
  assert.equal(getPaletteState({ visited: true, selected: 1, timeSec: 10 }), 'answered');
  assert.equal(getPaletteState({ visited: true, selected: null, markedForReview: true, timeSec: 5 }), 'marked');
  assert.equal(getPaletteState({ visited: true, selected: 2, markedForReview: true, timeSec: 5 }), 'answered_marked');
  assert.equal(validateHardExitPhrase('EXIT-SQUAD-ROOM'), true);
  assert.equal(validateHardExitPhrase('exit-squad-room'), false);
});

test('AFCAT full mocks preserve strict section order (English -> GA -> Maths -> Reasoning)', () => {
  const afcat = buildMockPaper(MOCK_CATALOG.find((m) => m.id === 'mock-afcat-1')!);
  assert.equal(afcat.questions.length, 100);
  assert.equal(afcat.questions.slice(0, 30).every((q) => q.subject === 'English'), true);
  assert.equal(afcat.questions.slice(30, 55).every((q) => q.subject === 'GA'), true);
  assert.equal(afcat.questions.slice(55, 75).every((q) => q.subject === 'Maths'), true);
  assert.equal(afcat.questions.slice(75, 100).every((q) => q.subject === 'Reasoning'), true);
});

test('TOPIC_PAPERS includes 5 papers of 10 Qs each for every big topic', () => {
  assert.ok(TOPIC_PAPERS.length >= 100);
  const sample = TOPIC_PAPERS[0];
  const paper = buildTopicPaper(sample);
  assert.equal(paper.questions.length, 10);
  assert.equal(paper.subject, sample.subject);
  assert.equal(paper.questions.every((q) => q.chapter === sample.topic), true);
  const setsForSameTopic = TOPIC_PAPERS.filter(
    (p) => p.exam === sample.exam && p.subject === sample.subject && p.topic === sample.topic,
  );
  assert.equal(setsForSameTopic.length, 5);
});

test('instant tasks, 22:30 deadline countdown, incomplete detection, and mutual removal', () => {
  assert.equal(evaluateInstantTaskStatus({}, ['u1', 'u2']), 'ACTIVE');
  assert.equal(evaluateInstantTaskStatus({ u1: '2026-12-26T10:00:00Z' }, ['u1', 'u2']), 'ACTIVE');
  assert.equal(
    evaluateInstantTaskStatus(
      { u1: '2026-12-26T10:00:00Z', u2: '2026-12-26T10:05:00Z' },
      ['u1', 'u2'],
    ),
    'DONE',
  );

  const deadlineIso = getDailyDeadlineIso('2026-12-26');
  const dlDate = new Date(deadlineIso);
  assert.equal(dlDate.getHours(), 22);
  assert.equal(dlDate.getMinutes(), 30);

  assert.equal(formatCountdown(3665_000), '01h 01m 05s left');
  assert.equal(formatCountdown(0), 'Deadline passed (22:30)');

  const pastTask: RoomTask = {
    id: 't-old',
    title: 'Old Task',
    exam: 'AFCAT',
    subject: 'Maths',
    proposedBy: 'u1',
    acknowledgedBy: ['u1', 'u2'],
    completedBy: { u1: '2026-12-25T18:00:00Z' },
    status: 'ACTIVE',
    dateKey: '2026-12-25',
    deadlineAt: '2026-12-25T22:30:00.000Z',
    removalRequests: ['u1'],
    createdAt: '2026-12-25T10:00:00.000Z',
  };
  assert.equal(isTaskIncomplete(pastTask, ['u1', 'u2'], new Date('2026-12-26T10:00:00.000Z').getTime()), true);
  assert.equal(canRemoveIncompleteTask(pastTask, ['u1', 'u2']), false);
  assert.equal(canRemoveIncompleteTask({ ...pastTask, removalRequests: ['u1', 'u2'] }, ['u1', 'u2']), true);
});

test('duplicate task prevention, automatic deduplication, and local dateKey format', () => {
  const localDate = new Date(2026, 11, 27, 0, 15, 0); // 12:15 AM local
  assert.equal(getTodayDateKey(localDate), '2026-12-27');

  const t1: RoomTask = {
    id: 'a1',
    title: 'Finish AFCAT Mock 1',
    exam: 'AFCAT',
    subject: 'All Subjects',
    proposedBy: 'u1',
    acknowledgedBy: ['u1', 'u2'],
    completedBy: {},
    status: 'ACTIVE',
    dateKey: '2026-12-27',
    linkedTestId: 'mock-afcat-1',
    createdAt: '2026-12-27T01:00:00.000Z',
  };
  const t2: RoomTask = {
    ...t1,
    id: 'a2',
    completedBy: { u1: '2026-12-27T02:00:00.000Z' },
    createdAt: '2026-12-27T01:00:05.000Z',
  };
  const t3: RoomTask = {
    id: 'm1',
    title: 'Revise Polity Notes',
    exam: 'CDS',
    subject: 'GS',
    proposedBy: 'u1',
    acknowledgedBy: ['u1', 'u2'],
    completedBy: {},
    status: 'ACTIVE',
    dateKey: '2026-12-27',
    createdAt: '2026-12-27T01:05:00.000Z',
  };

  assert.equal(isTestLinkedInTasks([t1], 'mock-afcat-1'), true);
  assert.equal(isTestLinkedInTasks([t1], 'mock-afcat-2'), false);
  assert.ok(findDuplicateTask([t1], { title: 'Anything', dateKey: '2026-12-28', linkedTestId: 'mock-afcat-1' }));
  assert.ok(findDuplicateTask([t3], { title: '  revise  polity notes ', dateKey: '2026-12-27' }));
  assert.equal(findDuplicateTask([t3], { title: 'Revise Polity Notes', dateKey: '2026-12-28' }), undefined);

  const deduped = deduplicateTasks([t1, t2, t3]);
  assert.equal(deduped.length, 2);
  const keptMock = deduped.find((t) => t.linkedTestId === 'mock-afcat-1');
  assert.equal(keptMock?.id, 'a2'); // Keeps the task with more progress
});

test('every TOPIC_PAPERS set is topic-exact with 4 unique options, no fake 2026 tags, and zero cross-topic leakage', () => {
  const stdForbidden = /\b(time & work|profit|loss|compound interest|simple interest|trigonometry|sin\s*\(|cos\s*\(|median|mode|variance)\b/i;
  const stdRequired = /\b(speed|distance|train|boat|stream|km\/h|m\/s|bridge|platform|pole|journey|average speed|upstream|downstream|time taken)\b/i;

  for (const entry of TOPIC_PAPERS) {
    const paper = buildTopicPaper(entry);
    assert.equal(paper.questions.length, 10, `${entry.id} should have 10 questions`);
    assert.equal(paper.subject, entry.subject, `${entry.id} subject mismatch`);

    const seenTexts = new Set<string>();
    for (const q of paper.questions) {
      assert.equal(q.chapter, entry.topic, `${entry.id} has mismatched chapter ${q.chapter}`);
      assert.equal(q.subject, entry.subject, `${entry.id} has mismatched question subject ${q.subject}`);
      assert.equal(q.options.length, 4, `${entry.id} (${q.id}) must have 4 options`);
      assert.ok(q.correctIndex >= 0 && q.correctIndex <= 3, `${entry.id} (${q.id}) invalid correctIndex`);
      assert.equal(/2026/.test(q.yearTag), false, `${entry.id} (${q.id}) has fake 2026 tag: ${q.yearTag}`);

      const optKeys = q.options.map((o) => o.trim().toLowerCase());
      assert.equal(new Set(optKeys).size, 4, `${entry.id} (${q.id}) has duplicate options: ${JSON.stringify(q.options)}`);
      assert.ok(optKeys.every((o) => o.length > 0), `${entry.id} (${q.id}) has empty option`);

      const normSignature = `${q.qText.trim().toLowerCase()}||${[...optKeys].sort().join('|')}`;
      assert.equal(seenTexts.has(normSignature), false, `${entry.id} has duplicate question: ${q.qText} (${q.options.join(', ')})`);
      seenTexts.add(normSignature);

      if (entry.topic === 'Speed, Time & Distance') {
        assert.equal(stdForbidden.test(q.qText), false, `${entry.id} leaked unrelated topic: ${q.qText}`);
        assert.equal(stdRequired.test(q.qText), true, `${entry.id} missing speed/distance content: ${q.qText}`);
      }
    }
  }
});

test('squad task status and incomplete removal work accurately for solo, 2, 3, and 50 members', () => {
  const nowPast = new Date('2026-12-27T10:00:00.000Z').getTime();
  const baseTask: RoomTask = {
    id: 't-squad',
    title: 'Speed, Time & Distance Set 1',
    exam: 'AFCAT',
    subject: 'Maths',
    proposedBy: 'u1',
    acknowledgedBy: ['u1'],
    completedBy: {},
    status: 'ACTIVE',
    dateKey: '2026-12-26',
    deadlineAt: '2026-12-26T22:30:00.000Z',
    linkedTestId: 'topic-afcat-maths-speed-time-distance-1',
    removalRequests: [],
    createdAt: '2026-12-26T09:00:00.000Z',
  };

  // Solo (1 member)
  assert.equal(evaluateInstantTaskStatus({}, ['u1']), 'ACTIVE');
  assert.equal(evaluateInstantTaskStatus({ u1: '2026-12-26T12:00:00Z' }, ['u1']), 'DONE');
  assert.equal(isTaskIncomplete(baseTask, ['u1'], nowPast), true);
  assert.equal(canRemoveIncompleteTask({ ...baseTask, removalRequests: ['u1'] }, ['u1']), true);

  // 2 members
  assert.equal(evaluateInstantTaskStatus({ u1: 't1' }, ['u1', 'u2']), 'ACTIVE');
  assert.equal(evaluateInstantTaskStatus({ u1: 't1', u2: 't2' }, ['u1', 'u2']), 'DONE');

  // 3 members (e.g., all 3 attempt or 2 of 3 attempt)
  const three = ['u1', 'u2', 'u3'];
  assert.equal(evaluateInstantTaskStatus({ u1: 't1', u2: 't2' }, three), 'ACTIVE');
  assert.equal(evaluateInstantTaskStatus({ u1: 't1', u2: 't2', u3: 't3' }, three), 'DONE');
  assert.equal(
    isTaskIncomplete({ ...baseTask, completedBy: { u1: 't1', u2: 't2' } }, three, nowPast),
    true,
  );
  assert.equal(
    canRemoveIncompleteTask({ ...baseTask, removalRequests: ['u1', 'u2'] }, three),
    false,
  );
  assert.equal(
    canRemoveIncompleteTask({ ...baseTask, removalRequests: three }, three),
    true,
  );

  // 50 members
  const fifty = Array.from({ length: 50 }, (_, i) => `u${i + 1}`);
  const fortyNineDone = Object.fromEntries(fifty.slice(0, 49).map((id) => [id, '2026-12-26T12:00:00Z']));
  const fiftyDone = Object.fromEntries(fifty.map((id) => [id, '2026-12-26T12:00:00Z']));
  assert.equal(evaluateInstantTaskStatus(fortyNineDone, fifty), 'ACTIVE');
  assert.equal(evaluateInstantTaskStatus(fiftyDone, fifty), 'DONE');
  assert.equal(
    isTaskIncomplete({ ...baseTask, completedBy: fortyNineDone }, fifty, nowPast),
    true,
  );
  assert.equal(
    canRemoveIncompleteTask({ ...baseTask, removalRequests: fifty.slice(0, 49) }, fifty),
    false,
  );
  assert.equal(
    canRemoveIncompleteTask({ ...baseTask, removalRequests: fifty }, fifty),
    true,
  );
});

test('custom task deadline defaults to 22:30, caps at 23:30, and latest task sets day end', () => {
  assert.equal(normalizeDeadlineTime(undefined), '22:30');
  assert.equal(normalizeDeadlineTime(''), '22:30');
  assert.equal(normalizeDeadlineTime('invalid'), '22:30');
  assert.equal(normalizeDeadlineTime('21:15'), '21:15');
  assert.equal(normalizeDeadlineTime('23:30'), '23:30');
  assert.equal(normalizeDeadlineTime('23:45'), '23:30');
  assert.equal(normalizeDeadlineTime('23:59'), '23:30');

  const dlCapped = getDailyDeadlineIso('2026-12-28', '23:55');
  assert.equal(extractDeadlineTimeLabel(dlCapped), '23:30');
  assert.equal(formatCountdown(0, '23:30'), 'Deadline passed (23:30)');

  const makeTask = (id: string, dateKey: string, time: string): RoomTask => ({
    id,
    title: `Task ${id}`,
    exam: 'AFCAT',
    subject: 'Maths',
    proposedBy: 'u1',
    acknowledgedBy: ['u1'],
    completedBy: {},
    status: 'ACTIVE',
    dateKey,
    deadlineAt: getDailyDeadlineIso(dateKey, time),
    createdAt: '2026-12-28T09:00:00.000Z',
  });

  // No tasks today -> default 22:30
  assert.equal(getLatestDayEndTime([], '2026-12-28'), '22:30');
  // Ignores yesterday's 23:30 task
  assert.equal(
    getLatestDayEndTime([makeTask('old', '2026-12-27', '23:30')], '2026-12-28'),
    '22:30',
  );
  // Latest task today wins (23:15 over 21:00 and 22:30)
  assert.equal(
    getLatestDayEndTime(
      [
        makeTask('t1', '2026-12-28', '21:00'),
        makeTask('t2', '2026-12-28', '23:15'),
        makeTask('t3', '2026-12-28', '22:30'),
      ],
      '2026-12-28',
    ),
    '23:15',
  );
});

test('reattempt copy naming, Firestore-safe IDs, and completion notification parsing work cleanly', () => {
  assert.equal(stripReattemptSuffix('AFCAT Maths PYQ'), 'AFCAT Maths PYQ');
  assert.equal(stripReattemptSuffix('AFCAT Maths PYQ (Reattempt #2)'), 'AFCAT Maths PYQ');
  assert.equal(stripReattemptSuffix('AFCAT Maths PYQ  (reattempt #12) '), 'AFCAT Maths PYQ');

  const firstCopy = getNextReattemptInfo(
    'topic-afcat-maths-time-work-1',
    'AFCAT Maths: Time & Work — Set 1',
    [{ id: 'topic-afcat-maths-time-work-1', title: 'AFCAT Maths: Time & Work — Set 1' }],
    [],
  );
  assert.equal(firstCopy.id, 'topic-afcat-maths-time-work-1-re-2');
  assert.equal(firstCopy.title, 'AFCAT Maths: Time & Work — Set 1 (Reattempt #2)');
  assert.equal(firstCopy.attemptNumber, 2);
  assert.match(firstCopy.id, /^[a-zA-Z0-9_-]{1,128}$/);

  const secondCopy = getNextReattemptInfo(
    firstCopy.id,
    firstCopy.title,
    [
      { id: 'topic-afcat-maths-time-work-1', title: 'AFCAT Maths: Time & Work — Set 1' },
      { id: firstCopy.id, title: firstCopy.title },
    ],
    [],
  );
  assert.equal(secondCopy.id, 'topic-afcat-maths-time-work-1-re-3');
  assert.equal(secondCopy.title, 'AFCAT Maths: Time & Work — Set 1 (Reattempt #3)');
  assert.equal(secondCopy.attemptNumber, 3);

  // Very long IDs stay within Firestore's 128-char isValidId limit
  const longId = `test-${'a'.repeat(180)}`;
  const longCopy = getNextReattemptInfo(longId, `Long ${'Title '.repeat(40)}`, [], []);
  assert.ok(longCopy.id.length <= 128);
  assert.ok(longCopy.title.length <= 160);
  assert.match(longCopy.id, /^[a-zA-Z0-9_-]+$/);
  assert.ok(longCopy.title.endsWith('(Reattempt #2)'));

  // Parsing completion notification messages
  assert.equal(
    parseCompletionTestTitle('Arjun finished "AFCAT Maths: Time & Work — Set 1".'),
    'AFCAT Maths: Time & Work — Set 1',
  );
  assert.equal(
    parseCompletionTestTitle('Amit finished "AFCAT Mock 1 (Reattempt #2)".'),
    'AFCAT Mock 1 (Reattempt #2)',
  );
  assert.equal(parseCompletionTestTitle('Lalit added "Maths Revision" for today.'), null);
});

test('video URL validation, YouTube thumbnail extraction, host label, and test source labels', () => {
  // Valid external URLs & bare domains
  assert.equal(getSafeExternalUrl('https://youtu.be/dQw4w9WgXcQ'), 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(getSafeExternalUrl('http://example.com/lecture'), 'http://example.com/lecture');
  assert.equal(getSafeExternalUrl('youtu.be/dQw4w9WgXcQ'), 'https://youtu.be/dQw4w9WgXcQ');

  // Rejected unsafe or malformed URLs
  assert.equal(getSafeExternalUrl(''), null);
  assert.equal(getSafeExternalUrl('   '), null);
  assert.equal(getSafeExternalUrl('javascript:alert(1)'), null);
  assert.equal(getSafeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(getSafeExternalUrl('not-a-domain'), null);
  assert.equal(getSafeExternalUrl(`https://example.com/${'a'.repeat(500)}`), null);

  // YouTube video ID & thumbnail across URL variants
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90s'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=abc123'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://m.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/live/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://vimeo.com/123456789'), null);

  assert.equal(
    getYouTubeThumbnailUrl('https://youtu.be/dQw4w9WgXcQ'),
    'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  );
  assert.equal(getYouTubeThumbnailUrl('https://vimeo.com/123456789'), null);

  // Host labels
  assert.equal(getVideoHostLabel('https://youtu.be/dQw4w9WgXcQ'), 'YouTube');
  assert.equal(getVideoHostLabel('https://vimeo.com/123456789'), 'vimeo.com');
  assert.equal(getVideoHostLabel(''), 'Video');

  // Test source labels
  assert.equal(getTestSourceLabel('FULL_MOCK'), 'Full Mock');
  assert.equal(getTestSourceLabel('PYQ'), 'PYQ / Topic');
  assert.equal(getTestSourceLabel('CHAPTER_DRILL'), 'Practice');
  assert.equal(getTestSourceLabel('DAILY_AI'), 'AI Test');
  assert.equal(getTestSourceLabel('ADMIN'), 'Admin');
});

test('deduplicateNotifications collapses duplicate completions/nudges and formatUpdateTimestamp formats cleanly', () => {
  const sample: RoomNotification[] = [
    {
      id: 'n1',
      type: 'COMPLETION',
      fromUid: 'amit',
      fromName: 'Amit',
      toUid: null,
      message: 'Amit finished "Only revise time and work".',
      createdAt: '2027-01-01T08:00:00.000Z',
    },
    {
      id: 'n2',
      type: 'COMPLETION',
      fromUid: 'amit',
      fromName: 'Amit',
      toUid: null,
      message: 'Amit finished "Only revise time and work".',
      createdAt: '2027-01-01T08:02:00.000Z',
    },
    {
      id: 'n3',
      type: 'COMPLETION',
      fromUid: 'arjun',
      fromName: 'Arjun',
      toUid: null,
      message: 'Arjun finished "Complete reasoning class till 4 hours".',
      createdAt: '2027-01-01T09:00:00.000Z',
    },
    {
      id: 'n4',
      type: 'NUDGE',
      fromUid: 'lalit',
      fromName: 'Lalit',
      toUid: 'amit',
      message: 'Lalit reminded Amit to finish maths.',
      createdAt: '2027-01-01T09:05:00.000Z',
    },
    {
      id: 'n5',
      type: 'NUDGE',
      fromUid: 'lalit',
      fromName: 'Lalit',
      toUid: 'amit',
      message: 'Lalit reminded Amit to finish maths.',
      createdAt: '2027-01-01T09:05:30.000Z',
    },
    {
      id: 'n6',
      type: 'NUDGE',
      fromUid: 'lalit',
      fromName: 'Lalit',
      toUid: 'amit',
      message: 'Lalit reminded Amit to finish maths.',
      createdAt: '2027-01-01T09:10:00.000Z',
    },
  ];

  const deduped = deduplicateNotifications(sample);
  assert.equal(deduped.length, 4);
  assert.equal(deduped[0].id, 'n6'); // newest nudge kept
  assert.equal(deduped[1].id, 'n5'); // > 60s gap keeps earlier nudge
  assert.equal(deduped[2].id, 'n3'); // Arjun completion
  assert.equal(deduped[3].id, 'n2'); // newest Amit completion kept

  const baseNow = new Date(2027, 0, 1, 15, 30, 0).getTime();
  assert.equal(formatUpdateTimestamp(new Date(baseNow - 20_000).toISOString(), baseNow), 'Just now');
  assert.equal(formatUpdateTimestamp(new Date(baseNow - 5 * 60_000).toISOString(), baseNow), '5m ago');
  assert.match(formatUpdateTimestamp(new Date(baseNow - 3 * 3600_000).toISOString(), baseNow), /^Today,/);
  assert.match(formatUpdateTimestamp(new Date(baseNow - 24 * 3600_000).toISOString(), baseNow), /^Yesterday,/);
  assert.match(formatUpdateTimestamp(new Date(baseNow - 5 * 24 * 3600_000).toISOString(), baseNow), /\d+ \w+,/);
  assert.equal(formatUpdateTimestamp('invalid-date', baseNow), '');
});

test('pickBestAppUpdate validates HTTPS URLs, compares build codes, and picks the newest release', () => {
  const httpsApk = 'https://github.com/Lalithishwar/Aimbook/releases/latest/download/Aimbook.apk';

  // Returns null when no candidate is strictly newer than installed version
  assert.equal(pickBestAppUpdate([null, undefined, {}], 7), null);
  assert.equal(
    pickBestAppUpdate(
      [
        { latestVersion: '1.0.5', latestVersionCode: 6, apkDownloadUrl: httpsApk },
        { latestVersion: '1.0.6', latestVersionCode: 7, apkDownloadUrl: httpsApk },
      ],
      7,
    ),
    null,
  );

  // Rejects empty, malformed, and non-HTTPS URLs
  assert.equal(
    pickBestAppUpdate(
      [
        { latestVersion: '1.0.7', latestVersionCode: 8, apkDownloadUrl: '' },
        { latestVersion: '1.0.7', latestVersionCode: 8, apkDownloadUrl: 'http://example.com/Aimbook.apk' },
        { latestVersion: '1.0.7', latestVersionCode: 8, apkDownloadUrl: 'javascript:alert(1)' },
      ],
      7,
    ),
    null,
  );

  // Picks highest valid build code across Firestore vs stale API and ignores invalid higher code
  const chosen = pickBestAppUpdate(
    [
      { latestVersion: '1.0.7', latestVersionCode: 8, apkDownloadUrl: httpsApk, releaseNotes: 'Old API' },
      {
        latestVersion: ' 1.0.8 ',
        latestVersionCode: 9,
        apkDownloadUrl: `  ${httpsApk}  `,
        releaseNotes: '  Permanent Firestore update check  ',
        forceUpdate: true,
        updatedAt: '2027-01-01T10:00:00.000Z',
      },
      { latestVersion: '2.0.0', latestVersionCode: 20, apkDownloadUrl: 'http://insecure.example/app.apk' },
    ],
    7,
  );
  assert.deepEqual(chosen, {
    latestVersion: '1.0.8',
    latestVersionCode: 9,
    apkDownloadUrl: httpsApk,
    releaseNotes: 'Permanent Firestore update check',
    forceUpdate: true,
    updatedAt: '2027-01-01T10:00:00.000Z',
  });
});
