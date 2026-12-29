import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  updateProfile as fbUpdateProfile,
  type User,
} from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../firebase/config';
import {
  clearHandoffState,
  listenForAppAuthCallbacks,
  signInWithGoogleSmart,
  signOutSmart,
} from '../firebase/authHelper';
import {
  getCurrentNotificationPermission,
  isNativePushCompiled,
  listenForNativePushEvents,
  requestNotificationPermissionAndToken,
  sendRoomPushAlert,
  showBrowserNotification,
  syncExistingPushToken,
  type PushRegistrationResult,
  type PushSendOutcome,
} from '../firebase/notifications';
import { SEED_ANNOUNCEMENTS, SEED_QUESTIONS } from '../data/seedData';
import { DEFAULT_AVATAR, isValidAvatarUrl } from '../utils/profileAvatars';
import { buildMockPaper, buildTopicPaper, MOCK_CATALOG, TOPIC_PAPERS } from '../data/mockCatalog';
import { apiUrl } from '../utils/apiBase';
import { playReminderSound } from '../utils/sound';
import type {
  AdminAnnouncement,
  DoubtMessage,
  ExamMode,
  NotifPrefs,
  PausedAttempt,
  PlatformSettings,
  Question,
  Room,
  RoomNotification,
  RoomTask,
  TaskExam,
  TestAttempt,
  TestPaper,
  UserProfile,
} from '../types';
import {
  calculateAutoDurationSeconds,
  canRemoveIncompleteTask,
  deduplicateTasks,
  evaluateInstantTaskStatus,
  evaluateTaskStatus,
  findDuplicateTask,
  generateInviteCode,
  getDailyDeadlineIso,
  getMarkingForTest,
  getTodayDateKey,
  isTestLinkedInTasks,
  normalizeDeadlineTime,
  normalizeExamMode,
  normalizeTaskTitle,
  scoreAttempt,
} from '../utils/examEngine';

const PAUSED_STORAGE_KEY = 'aimbook_paused_attempts_v1';

interface TopAlertItem {
  id: string;
  title: string;
  message: string;
}

interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

interface AimbookContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  user: UserProfile | null;
  room: Room | null;
  tasks: RoomTask[];
  tests: TestPaper[];
  questionBank: Question[];
  announcements: AdminAnnouncement[];
  platformSettings: PlatformSettings;
  attemptsByTest: Record<string, Record<string, TestAttempt>>;
  doubtsByKey: Record<string, DoubtMessage[]>;
  notifications: RoomNotification[];
  pausedAttempts: Record<string, PausedAttempt>;
  activeTest: TestPaper | null;
  activeResumeState: PausedAttempt | null;
  selectedCompareTestId: string | null;
  topAlert: TopAlertItem | null;
  toasts: ToastItem[];
  authError: string | null;
  browserAuthPending: boolean;
  signInWithGoogle: () => Promise<void>;
  cancelBrowserAuth: () => void;
  signOut: () => Promise<void>;
  createRoom: (name: string) => Promise<string | null>;
  joinRoomByCode: (code: string) => Promise<string | null>;
  leaveRoomPermanently: () => Promise<void>;
  setExamMode: (mode: ExamMode) => Promise<void>;
  updateNotifPrefs: (prefs: Partial<NotifPrefs>) => Promise<void>;
  registerDevicePush: () => Promise<PushRegistrationResult>;
  updateUserProfile: (updates: { name: string; photoURL: string }) => Promise<boolean>;
  proposeTask: (
    title: string,
    exam: TaskExam,
    subject: string,
    linkedTest?: { id: string; title: string } | null,
    deadlineTime?: string | null,
  ) => Promise<boolean>;
  isTestInTasks: (testId: string) => boolean;
  loadDoubtsForTest: (testId: string, questionCount: number) => Promise<void>;
  acknowledgeTask: (taskId: string) => Promise<void>;
  toggleTaskComplete: (taskId: string) => Promise<void>;
  requestRemoveTask: (taskId: string) => Promise<void>;
  nudgeMember: (toUid: string, contextLabel: string) => Promise<void>;
  createTestPaper: (paper: TestPaper) => Promise<void>;
  buildChapterDrill: (params: {
    exam: ExamMode;
    subject: string;
    chapter: string;
    count: number;
    statementOnly: boolean;
  }) => Promise<TestPaper>;
  launchMistakeRetest: () => Promise<TestPaper | null>;
  startExam: (paper: TestPaper) => void;
  resumePausedExam: (testId: string) => void;
  pauseAndExitExam: (snapshot: PausedAttempt) => void;
  clearPausedExam: (testId: string) => void;
  exitExam: () => void;
  submitAttempt: (
    paper: TestPaper,
    answers: TestAttempt['answers'],
    timeTakenSeconds: number,
    tabSwitches: number,
  ) => Promise<void>;
  addDoubtMessage: (
    testId: string,
    qIndex: number,
    text: string,
    kind: 'DOUBT' | 'REVERSE_EXPLAIN',
  ) => Promise<void>;
  setSelectedCompareTestId: (testId: string | null) => void;
  refreshCatalog: () => Promise<void>;
  triggerTopAlert: (title: string, message: string, playSound?: boolean) => void;
  dismissTopAlert: () => void;
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
}

const DEFAULT_SETTINGS: PlatformSettings = {
  appName: 'Aimbook',
  allowAiGeneration: true,
  dailyAiLimitPerRoom: 5,
  defaultExamMode: 'AFCAT',
  maintenanceBanner: '',
};

const DEFAULT_NOTIF_PREFS: NotifPrefs = {
  nudge: true,
  completion: true,
  taskProposal: true,
};

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

const AimbookContext = createContext<AimbookContextValue | null>(null);

export function AimbookProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [tasks, setTasks] = useState<RoomTask[]>([]);
  const [tests, setTests] = useState<TestPaper[]>([]);
  const [questionBank, setQuestionBank] = useState<Question[]>(SEED_QUESTIONS);
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>(SEED_ANNOUNCEMENTS);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [attemptsByTest, setAttemptsByTest] = useState<Record<string, Record<string, TestAttempt>>>({});
  const [doubtsByKey, setDoubtsByKey] = useState<Record<string, DoubtMessage[]>>({});
  const [notifications, setNotifications] = useState<RoomNotification[]>([]);
  const [pausedAttempts, setPausedAttempts] = useState<Record<string, PausedAttempt>>(() => {
    try {
      const raw = localStorage.getItem(PAUSED_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, PausedAttempt>) : {};
    } catch {
      return {};
    }
  });
  const [activeTest, setActiveTest] = useState<TestPaper | null>(null);
  const [activeResumeState, setActiveResumeState] = useState<PausedAttempt | null>(null);
  const [selectedCompareTestId, setSelectedCompareTestId] = useState<string | null>(null);
  const [topAlert, setTopAlert] = useState<TopAlertItem | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);
  const [browserAuthPending, setBrowserAuthPending] = useState(false);

  const notifSeenRef = useRef<Set<string>>(new Set());
  const topAlertTimerRef = useRef<number | null>(null);
  const pendingTaskKeysRef = useRef<Set<string>>(new Set());
  const nudgeCooldownRef = useRef<Record<string, number>>({});
  const savedPushTokenRef = useRef<string | null>(null);
  const retestBusyRef = useRef(false);
  const globalTestsRef = useRef<TestPaper[]>([]);

  const persistPaused = useCallback((next: Record<string, PausedAttempt>) => {
    setPausedAttempts(next);
    try {
      localStorage.setItem(PAUSED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }, []);

  const dismissTopAlert = useCallback(() => {
    if (topAlertTimerRef.current) {
      window.clearTimeout(topAlertTimerRef.current);
      topAlertTimerRef.current = null;
    }
    setTopAlert(null);
  }, []);

  const triggerTopAlert = useCallback(
    (title: string, message: string, playSound = true) => {
      if (playSound) playReminderSound();
      if (topAlertTimerRef.current) window.clearTimeout(topAlertTimerRef.current);
      setTopAlert({ id: `${Date.now()}`, title, message });
      topAlertTimerRef.current = window.setTimeout(() => {
        setTopAlert(null);
        topAlertTimerRef.current = null;
      }, 6000);
    },
    [],
  );

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let added = false;
    setToasts((prev) => {
      if (prev.some((t) => t.message === message)) return prev;
      added = true;
      return [...prev.slice(-3), { id, message, tone }];
    });
    window.setTimeout(() => {
      if (!added) return;
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/catalog/bootstrap'));
      if (!res.ok) return;
      const data = (await res.json()) as {
        questions?: Question[];
        tests?: TestPaper[];
        announcements?: AdminAnnouncement[];
        settings?: PlatformSettings;
      };
      if (Array.isArray(data.questions) && data.questions.length > 0) {
        setQuestionBank(data.questions);
      }
      if (Array.isArray(data.announcements)) {
        setAnnouncements(data.announcements);
      }
      if (data.settings) {
        setPlatformSettings({
          ...data.settings,
          defaultExamMode: normalizeExamMode(data.settings.defaultExamMode),
        });
      }
      if (Array.isArray(data.tests) && data.tests.length > 0) {
        const normalized = data.tests.map((t) => ({ ...t, exam: normalizeExamMode(t.exam) }));
        globalTestsRef.current = normalized;
        setTests((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const merged = [...prev];
          for (const t of normalized) {
            if (!existingIds.has(t.id)) merged.push(t);
          }
          return merged.length > 0 ? merged : normalized;
        });
      }
    } catch {
      // Offline fallback keeps bundled seed catalog
    }
  }, []);

  // Boot catalog + connection check + Firebase Auth listener
  useEffect(() => {
    void refreshCatalog();
    void testFirestoreConnection();

    const stopAppAuthListener = listenForAppAuthCallbacks({
      onSuccess: () => {
        setBrowserAuthPending(false);
        setAuthError(null);
        pushToast('Signed in with Google.', 'success');
      },
      onCancelled: () => {
        setBrowserAuthPending(false);
        pushToast('Google sign-in was cancelled.', 'info');
      },
      onError: (msg) => {
        setBrowserAuthPending(false);
        setAuthError(msg);
        pushToast(msg, 'error');
      },
    });

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setUser(null);
        setRoom(null);
        setAuthReady(true);
        return;
      }
      setBrowserAuthPending(false);
      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        let profile: UserProfile;
        if (snap.exists()) {
          const data = snap.data();
          profile = {
            uid: fbUser.uid,
            name: data.name || fbUser.displayName || 'Officer Candidate',
            email: data.email || fbUser.email || '',
            photoURL: data.photoURL || fbUser.photoURL || DEFAULT_AVATAR,
            activeRoomId: data.activeRoomId ?? null,
            examMode: normalizeExamMode(data.examMode),
            notifPrefs: data.notifPrefs || { ...DEFAULT_NOTIF_PREFS },
          };
        } else {
          profile = {
            uid: fbUser.uid,
            name: fbUser.displayName || 'Officer Candidate',
            email: fbUser.email || '',
            photoURL: fbUser.photoURL || DEFAULT_AVATAR,
            activeRoomId: null,
            examMode: 'AFCAT',
            notifPrefs: { ...DEFAULT_NOTIF_PREFS },
          };
          await setDoc(userRef, {
            name: profile.name,
            email: profile.email,
            photoURL: profile.photoURL,
            activeRoomId: null,
            examMode: profile.examMode,
            notifPrefs: profile.notifPrefs,
            updatedAt: serverTimestamp(),
          });
        }

        // Permanent auto-rejoin query: find any room where memberIds contains uid
        const roomQuery = query(
          collection(db, 'rooms'),
          where('memberIds', 'array-contains', fbUser.uid),
          limit(1),
        );
        const roomsSnap = await getDocs(roomQuery);
        if (!roomsSnap.empty) {
          const roomDoc = roomsSnap.docs[0];
          profile.activeRoomId = roomDoc.id;
          if (!snap.exists() || snap.data().activeRoomId !== roomDoc.id) {
            await updateDoc(userRef, {
              activeRoomId: roomDoc.id,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          profile.activeRoomId = null;
        }
        setUser(profile);
      } catch (err) {
        console.error('Auth profile load error:', err);
        setAuthError('Signed in, but could not load your Firestore profile. Check connection and try again.');
      } finally {
        setAuthReady(true);
      }
    });

    return () => {
      stopAppAuthListener();
      unsubscribe();
    };
  }, [pushToast, refreshCatalog]);

  // Live Firestore subscriptions when signed into a room
  const activeRoomId = user?.activeRoomId ?? null;
  const currentUid = user?.uid ?? null;

  useEffect(() => {
    if (!activeRoomId || !currentUid) return;

    const roomPath = `rooms/${activeRoomId}`;
    const unsubRoom = onSnapshot(
      doc(db, 'rooms', activeRoomId),
      (snap) => {
        if (!snap.exists()) {
          setRoom(null);
          return;
        }
        const d = snap.data();
        setRoom({
          id: snap.id,
          name: d.name,
          inviteCode: d.inviteCode,
          memberIds: d.memberIds || [],
          members: d.members || {},
          sharedStreak: Number(d.sharedStreak || 0),
          createdAt: toIsoString(d.createdAt),
          lastActivityAt: toIsoString(d.lastActivityAt),
        });
      },
      (err) => handleFirestoreError(err, OperationType.GET, roomPath),
    );

    const tasksPath = `rooms/${activeRoomId}/tasks`;
    const unsubTasks = onSnapshot(
      query(collection(db, tasksPath), limit(50)),
      (snap) => {
        const list: RoomTask[] = snap.docs.map((tDoc) => {
          const d = tDoc.data();
          return {
            id: tDoc.id,
            title: d.title,
            exam: d.exam,
            subject: d.subject,
            proposedBy: d.proposedBy,
            acknowledgedBy: d.acknowledgedBy || [],
            completedBy: d.completedBy || {},
            status: d.status,
            dateKey: d.dateKey,
            deadlineAt: d.deadlineAt,
            linkedTestId: d.linkedTestId ?? null,
            linkedTestTitle: d.linkedTestTitle ?? null,
            removalRequests: Array.isArray(d.removalRequests) ? d.removalRequests : [],
            createdAt: toIsoString(d.createdAt),
          };
        });
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setTasks(deduplicateTasks(list));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, tasksPath),
    );

    const testsPath = `rooms/${activeRoomId}/tests`;
    const unsubTests = onSnapshot(
      query(collection(db, testsPath), limit(50)),
      (snap) => {
        const list: TestPaper[] = snap.docs.map((tDoc) => {
          const d = tDoc.data();
          return {
            id: tDoc.id,
            title: d.title,
            source: d.source,
            exam: normalizeExamMode(d.exam),
            subject: d.subject,
            durationSeconds: d.durationSeconds,
            marking: d.marking,
            questions: d.questions || [],
            createdBy: d.createdBy,
            createdAt: toIsoString(d.createdAt),
          };
        });
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const seen = new Set(list.map((t) => t.id));
        const merged = [...list];
        for (const gt of globalTestsRef.current) {
          if (!seen.has(gt.id)) {
            seen.add(gt.id);
            merged.push(gt);
          }
        }
        setTests(merged);
        if (merged.length > 0) {
          setSelectedCompareTestId((prev) => prev || merged[0].id);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, testsPath),
    );

    const notifPath = `rooms/${activeRoomId}/notifications`;
    const unsubNotifs = onSnapshot(
      query(collection(db, notifPath), limit(30)),
      (snap) => {
        const list: RoomNotification[] = snap.docs.map((nDoc) => {
          const d = nDoc.data();
          return {
            id: nDoc.id,
            type: d.type,
            fromUid: d.fromUid,
            fromName: d.fromName,
            toUid: d.toUid ?? null,
            message: d.message,
            createdAt: toIsoString(d.createdAt),
          };
        });
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        if (notifSeenRef.current.size > 0) {
          const newest = list.find((n) => !notifSeenRef.current.has(n.id));
          if (newest && newest.fromUid !== currentUid) {
            if (newest.type === 'NUDGE') {
              triggerTopAlert(`Reminder from ${newest.fromName.split(' ')[0]}`, newest.message, true);
            } else {
              pushToast(newest.message, 'info');
            }
            showBrowserNotification('Aimbook', newest.message);
          }
        }
        list.forEach((n) => notifSeenRef.current.add(n.id));
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, notifPath),
    );

    return () => {
      unsubRoom();
      unsubTasks();
      unsubTests();
      unsubNotifs();
    };
  }, [activeRoomId, currentUid, pushToast, triggerTopAlert]);

  // Live attempts listener for selected compare test in Firestore mode (instant mutual unlock!)
  useEffect(() => {
    if (!activeRoomId || !currentUid || !selectedCompareTestId) return;
    let unsubAll: (() => void) | null = null;
    const normalizeAttempt = (raw: Record<string, unknown>, fallbackUid: string): TestAttempt => ({
      uid: String(raw.uid || fallbackUid),
      submitted: Boolean(raw.submitted),
      score: Number(raw.score || 0),
      accuracy: Number(raw.accuracy || 0),
      correctCount: Number(raw.correctCount || 0),
      wrongCount: Number(raw.wrongCount || 0),
      unattemptedCount: Number(raw.unattemptedCount || 0),
      timeTakenSeconds: Number(raw.timeTakenSeconds || 0),
      tabSwitches: Number(raw.tabSwitches || 0),
      answers: (raw.answers && typeof raw.answers === 'object' ? raw.answers : {}) as TestAttempt['answers'],
      submittedAt: raw.submittedAt ? toIsoString(raw.submittedAt) : undefined,
    });
    const myAttemptRef = doc(
      db,
      'rooms',
      activeRoomId,
      'tests',
      selectedCompareTestId,
      'attempts',
      currentUid,
    );
    const unsubMine = onSnapshot(
      myAttemptRef,
      (mySnap) => {
        if (!mySnap.exists()) return;
        const mine = normalizeAttempt(mySnap.data(), currentUid);
        setAttemptsByTest((prev) => ({
          ...prev,
          [selectedCompareTestId]: { ...(prev[selectedCompareTestId] || {}), [currentUid]: mine },
        }));
        if (mine.submitted && !unsubAll) {
          unsubAll = onSnapshot(
            query(
              collection(db, 'rooms', activeRoomId, 'tests', selectedCompareTestId, 'attempts'),
              limit(50),
            ),
            (allSnap) => {
              const map: Record<string, TestAttempt> = {};
              allSnap.forEach((aDoc) => {
                map[aDoc.id] = normalizeAttempt(aDoc.data(), aDoc.id);
              });
              setAttemptsByTest((prev) => ({ ...prev, [selectedCompareTestId]: map }));
            },
            () => {
              // Locked until own attempt is submitted
            },
          );
        }
      },
      () => {
        // Locked until own attempt is submitted
      },
    );
    return () => {
      unsubMine();
      if (unsubAll) unsubAll();
    };
  }, [activeRoomId, currentUid, selectedCompareTestId]);

  // Discover existing attempts across ALL room tests and ALL task-linked tests (including past-deadline & done tasks)
  const probedAttemptIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    probedAttemptIdsRef.current.clear();
  }, [activeRoomId, currentUid]);

  useEffect(() => {
    if (!activeRoomId || !currentUid) return;
    const candidateIds = new Set<string>();
    for (const t of tests) candidateIds.add(t.id);
    for (const task of tasks) {
      if (task.linkedTestId) candidateIds.add(task.linkedTestId);
    }
    const toProbe = Array.from(candidateIds).filter((id) => !probedAttemptIdsRef.current.has(id));
    if (toProbe.length === 0) return;

    toProbe.forEach((id) => probedAttemptIdsRef.current.add(id));
    let active = true;

    const normalizeAttempt = (raw: Record<string, unknown>, fallbackUid: string): TestAttempt => ({
      uid: String(raw.uid || fallbackUid),
      submitted: Boolean(raw.submitted),
      score: Number(raw.score || 0),
      accuracy: Number(raw.accuracy || 0),
      correctCount: Number(raw.correctCount || 0),
      wrongCount: Number(raw.wrongCount || 0),
      unattemptedCount: Number(raw.unattemptedCount || 0),
      timeTakenSeconds: Number(raw.timeTakenSeconds || 0),
      tabSwitches: Number(raw.tabSwitches || 0),
      answers: (raw.answers && typeof raw.answers === 'object' ? raw.answers : {}) as TestAttempt['answers'],
      submittedAt: raw.submittedAt ? toIsoString(raw.submittedAt) : undefined,
    });

    void Promise.all(
      toProbe.map(async (testId) => {
        try {
          const mySnap = await getDoc(
            doc(db, 'rooms', activeRoomId, 'tests', testId, 'attempts', currentUid),
          );
          if (!active || !mySnap.exists()) return;
          const mine = normalizeAttempt(mySnap.data(), currentUid);
          if (mine.submitted) {
            const allSnap = await getDocs(
              query(
                collection(db, 'rooms', activeRoomId, 'tests', testId, 'attempts'),
                limit(50),
              ),
            );
            if (!active) return;
            const map: Record<string, TestAttempt> = {};
            allSnap.forEach((aDoc) => {
              map[aDoc.id] = normalizeAttempt(aDoc.data(), aDoc.id);
            });
            setAttemptsByTest((prev) => ({
              ...prev,
              [testId]: { ...(prev[testId] || {}), ...map },
            }));
          } else {
            setAttemptsByTest((prev) => ({
              ...prev,
              [testId]: { ...(prev[testId] || {}), [currentUid]: mine },
            }));
          }
        } catch {
          // Ignore individual read failures (e.g., locked or offline)
        }
      }),
    );

    return () => {
      active = false;
    };
  }, [activeRoomId, currentUid, tasks, tests]);

  const cancelBrowserAuth = useCallback(() => {
    clearHandoffState();
    setBrowserAuthPending(false);
    setAuthError(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const outcome = await signInWithGoogleSmart();
      if (outcome === 'browser_opened') {
        setBrowserAuthPending(true);
        pushToast('Finish Google sign-in in your browser to come right back here.', 'info');
        return;
      }
      pushToast('Signed in with Google.', 'success');
    } catch (err) {
      setBrowserAuthPending(false);
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(msg);
      pushToast('Could not complete Google Sign-In. Please try again.', 'error');
    }
  }, [pushToast]);

  const signOut = useCallback(async () => {
    setActiveTest(null);
    setActiveResumeState(null);
    setRoom(null);
    setTasks([]);
    setAttemptsByTest({});
    setDoubtsByKey({});
    setNotifications([]);
    await signOutSmart();
    setUser(null);
  }, []);

  const saveDevicePushToken = useCallback(async (uid: string, token: string) => {
    if (!token || token.length < 20 || savedPushTokenRef.current === `${uid}:${token}`) return;
    try {
      await updateDoc(doc(db, 'users', uid), {
        fcmTokens: arrayUnion(token),
        updatedAt: serverTimestamp(),
      });
      savedPushTokenRef.current = `${uid}:${token}`;
    } catch {
      // Non-blocking: ignore if user hit token limit or went offline
    }
  }, []);

  const registerDevicePush = useCallback(async (): Promise<PushRegistrationResult> => {
    const res = await requestNotificationPermissionAndToken();
    if (res.token && currentUid) {
      await saveDevicePushToken(currentUid, res.token);
    }
    return res;
  }, [currentUid, saveDevicePushToken]);

  useEffect(() => {
    if (!currentUid) return;
    const nativePushCompiled = isNativePushCompiled();
    const stopNativePush = listenForNativePushEvents({
      onToken: (token) => {
        void saveDevicePushToken(currentUid, token);
      },
      onForegroundNotification: (title, body) => {
        triggerTopAlert(title, body, true);
      },
      onReady: () => {
        // Call register() only after listeners are attached so cached tokens are never missed.
        void syncExistingPushToken();
      },
    });
    if (!nativePushCompiled) {
      void syncExistingPushToken().then((webToken) => {
        if (webToken) {
          void saveDevicePushToken(currentUid, webToken);
        }
      });
    }

    // Auto-ask for notification permission once right after login so users never forget.
    const promptKey = `aimbook_notif_auto_asked_v1_${currentUid}`;
    let timer: number | undefined;
    let alreadyAsked = false;
    try {
      alreadyAsked = localStorage.getItem(promptKey) === '1';
    } catch {
      alreadyAsked = false;
    }
    if (!alreadyAsked) {
      timer = window.setTimeout(() => {
        void (async () => {
          const perm = await getCurrentNotificationPermission();
          if (perm === 'default') {
            try {
              localStorage.setItem(promptKey, '1');
            } catch {
              // Ignore storage quota errors
            }
            const res = await registerDevicePush();
            if (res.permission === 'granted' && res.mode === 'native' && !res.nativeReady) {
              pushToast('Alerts allowed. Add GOOGLE_SERVICES_JSON in GitHub to enable closed-app push.', 'info');
            }
          } else if (perm === 'granted' || perm === 'denied') {
            try {
              localStorage.setItem(promptKey, '1');
            } catch {
              // Ignore storage quota errors
            }
          }
        })();
      }, 900);
    }

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      stopNativePush();
    };
  }, [currentUid, pushToast, registerDevicePush, saveDevicePushToken, triggerTopAlert]);

  const pushRoomNotification = useCallback(
    async (
      targetRoomId: string,
      type: RoomNotification['type'],
      message: string,
      toUid?: string,
    ): Promise<PushSendOutcome | null> => {
      if (!user) return null;
      const nId = `n-${Date.now()}`;
      const cleanMessage = message.slice(0, 280);
      try {
        await setDoc(doc(db, 'rooms', targetRoomId, 'notifications', nId), {
          type,
          fromUid: user.uid,
          fromName: user.name,
          toUid: toUid ?? null,
          message: cleanMessage,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Notification dispatch skipped:', err);
      }
      const pushTitle =
        type === 'NUDGE'
          ? 'Aimbook Reminder'
          : type === 'TASK_PROPOSAL'
            ? 'New Squad Task'
            : type === 'TEST_PUBLISHED'
              ? 'New Squad Test'
              : 'Squad Update';
      return sendRoomPushAlert({
        roomId: targetRoomId,
        type,
        title: pushTitle,
        message: cleanMessage,
        toUid,
      });
    },
    [user],
  );

  const createRoom = useCallback(
    async (name: string): Promise<string | null> => {
      if (!user) return 'Sign in first.';
      const trimmed = name.trim().slice(0, 80);
      if (!trimmed) return 'Enter a name for your Squad.';
      const newRoomId = `room-${Date.now()}`;
      const code = generateInviteCode();
      try {
        await setDoc(doc(db, 'rooms', newRoomId), {
          name: trimmed,
          inviteCode: code,
          memberIds: [user.uid],
          members: { [user.uid]: { name: user.name, photoURL: user.photoURL } },
          sharedStreak: 1,
          createdAt: serverTimestamp(),
          lastActivityAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'users', user.uid), {
          activeRoomId: newRoomId,
          updatedAt: serverTimestamp(),
        });
        setUser((prev) => (prev ? { ...prev, activeRoomId: newRoomId } : prev));
        pushToast(`Created ${trimmed}. Share invite code ${code}.`, 'success');
        return null;
      } catch (err) {
        console.error('Create room error:', err);
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('offline') || msg.includes('network')) {
          return 'You appear to be offline. Check your internet and try again.';
        }
        return 'Could not create the room right now. Please try again.';
      }
    },
    [pushToast, user],
  );

  const joinRoomByCode = useCallback(
    async (rawCode: string): Promise<string | null> => {
      if (!user) return 'Sign in first.';
      const stripped = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (stripped.length !== 6) {
        return 'Enter a valid 6-character invite code like AF7-K92.';
      }
      const code = `${stripped.slice(0, 3)}-${stripped.slice(3, 6)}`;
      try {
        const snap = await getDocs(
          query(collection(db, 'rooms'), where('inviteCode', '==', code), limit(1)),
        );
        if (snap.empty) return 'Invite code not found. Double-check the 6-character code.';
        const target = snap.docs[0];
        const targetData = target.data();
        const currentMembers = Array.isArray(targetData.memberIds) ? targetData.memberIds : [];
        if (!currentMembers.includes(user.uid)) {
          if (currentMembers.length >= 50) {
            return 'This Squad room is full (max 50 members).';
          }
          await updateDoc(doc(db, 'rooms', target.id), {
            memberIds: arrayUnion(user.uid),
            [`members.${user.uid}`]: { name: user.name, photoURL: user.photoURL },
            lastActivityAt: serverTimestamp(),
          });
        }
        await updateDoc(doc(db, 'users', user.uid), {
          activeRoomId: target.id,
          updatedAt: serverTimestamp(),
        });
        setUser((prev) => (prev ? { ...prev, activeRoomId: target.id } : prev));
        pushToast(`Joined ${targetData.name || 'Squad Room'}`, 'success');
        return null;
      } catch (err) {
        console.error('Join room error:', err);
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('permission')) {
          return 'Could not join right now due to room permissions. Please try again in a moment.';
        }
        if (msg.includes('offline') || msg.includes('network')) {
          return 'You appear to be offline. Check your internet and try again.';
        }
        return 'Could not join the room. Check the code and try again.';
      }
    },
    [pushToast, user],
  );

  const leaveRoomPermanently = useCallback(async () => {
    if (!user || !room) return;
    try {
      await updateDoc(doc(db, 'rooms', room.id), {
        memberIds: arrayRemove(user.uid),
        [`members.${user.uid}`]: deleteField(),
        lastActivityAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', user.uid), {
        activeRoomId: null,
        updatedAt: serverTimestamp(),
      });
      setUser((prev) => (prev ? { ...prev, activeRoomId: null } : prev));
      setRoom(null);
      pushToast('You have left the room.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}`);
    }
  }, [pushToast, room, user]);

  const setExamMode = useCallback(
    async (mode: ExamMode) => {
      if (!user) return;
      setUser((prev) => (prev ? { ...prev, examMode: mode } : prev));
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          examMode: mode,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user],
  );

  const updateNotifPrefs = useCallback(
    async (prefs: Partial<NotifPrefs>) => {
      if (!user) return;
      const merged: NotifPrefs = { ...user.notifPrefs, ...prefs };
      setUser((prev) => (prev ? { ...prev, notifPrefs: merged } : prev));
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          notifPrefs: merged,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user],
  );

  const updateUserProfile = useCallback(
    async (updates: { name: string; photoURL: string }): Promise<boolean> => {
      if (!user) return false;
      const cleanName = updates.name.trim().slice(0, 120);
      const rawPhoto = updates.photoURL.trim();
      if (cleanName.length < 2) {
        pushToast('Enter a name with at least 2 characters.', 'error');
        return false;
      }
      if (!isValidAvatarUrl(rawPhoto)) {
        pushToast('Use a valid https:// photo link (under 500 characters) or a built-in badge.', 'error');
        return false;
      }
      const cleanPhoto = rawPhoto || DEFAULT_AVATAR;

      try {
        if (auth.currentUser) {
          try {
            await fbUpdateProfile(auth.currentUser, {
              displayName: cleanName,
              photoURL: cleanPhoto,
            });
          } catch {
            // Firebase Auth may reject relative paths like /avatars/avatar-1.svg; Firestore still stores it
            try {
              await fbUpdateProfile(auth.currentUser, { displayName: cleanName });
            } catch {
              // Non-fatal
            }
          }
        }

        await updateDoc(doc(db, 'users', user.uid), {
          name: cleanName,
          photoURL: cleanPhoto,
          updatedAt: serverTimestamp(),
        });

        if (room) {
          await updateDoc(doc(db, 'rooms', room.id), {
            [`members.${user.uid}`]: { name: cleanName, photoURL: cleanPhoto },
            lastActivityAt: serverTimestamp(),
          });
          setRoom((prev) =>
            prev
              ? {
                  ...prev,
                  members: {
                    ...prev.members,
                    [user.uid]: { name: cleanName, photoURL: cleanPhoto },
                  },
                }
              : prev,
          );
        }

        setUser((prev) => (prev ? { ...prev, name: cleanName, photoURL: cleanPhoto } : prev));
        pushToast('Profile updated.', 'success');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
        return false;
      }
    },
    [pushToast, room, user],
  );

  const isTestInTasks = useCallback(
    (testId: string) => isTestLinkedInTasks(tasks, testId),
    [tasks],
  );

  const loadDoubtsForTest = useCallback(
    async (testId: string, questionCount: number) => {
      if (!activeRoomId) return;
      const limitQ = Math.min(50, questionCount);
      const next: Record<string, DoubtMessage[]> = {};
      await Promise.all(
        Array.from({ length: limitQ }, (_, idx) => idx).map(async (qIdx) => {
          const key = `${testId}_${qIdx}`;
          try {
            const snap = await getDocs(
              query(collection(db, 'rooms', activeRoomId, 'doubts', key, 'messages'), limit(20)),
            );
            if (!snap.empty) {
              const msgs: DoubtMessage[] = snap.docs.map((dDoc) => {
                const d = dDoc.data();
                return {
                  id: dDoc.id,
                  senderUid: d.senderUid,
                  senderName: d.senderName,
                  text: d.text,
                  kind: d.kind,
                  createdAt: toIsoString(d.createdAt),
                };
              });
              msgs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
              next[key] = msgs;
            }
          } catch {
            // Skip unreadable thread gracefully
          }
        }),
      );
      if (Object.keys(next).length > 0) {
        setDoubtsByKey((prev) => ({ ...prev, ...next }));
      }
    },
    [activeRoomId],
  );

  const proposeTask = useCallback(
    async (
      title: string,
      exam: TaskExam,
      subject: string,
      linkedTest?: { id: string; title: string } | null,
      deadlineTime?: string | null,
    ): Promise<boolean> => {
      if (!user || !room) return false;
      const trimmed = title.trim().slice(0, 160);
      if (!trimmed) return false;
      const today = getTodayDateKey();
      const dedupeKey = linkedTest?.id
        ? `linked::${linkedTest.id}`
        : `manual::${today}::${normalizeTaskTitle(trimmed)}`;

      // Guard against rapid double-clicks before state updates
      if (pendingTaskKeysRef.current.has(dedupeKey)) {
        return false;
      }

      // Check existing tasks so the same test (or identical daily task) is never added twice
      const existingDup = findDuplicateTask(tasks, {
        title: trimmed,
        dateKey: today,
        linkedTestId: linkedTest?.id ?? null,
      });
      if (existingDup) {
        pushToast(
          linkedTest?.id
            ? `"${linkedTest.title}" is already in Tasks.`
            : 'That task is already on today’s list.',
          'warning',
        );
        return false;
      }

      pendingTaskKeysRef.current.add(dedupeKey);
      try {
        // Deterministic ID for linked tests prevents race-condition duplicates across devices
        const safeTestSlug = linkedTest?.id
          ? linkedTest.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100)
          : '';
        const taskId = safeTestSlug ? `linked-${safeTestSlug}` : `task-${Date.now()}`;
        const safeDeadlineTime = normalizeDeadlineTime(deadlineTime);
        const deadlineAt = getDailyDeadlineIso(today, safeDeadlineTime);
        const task: RoomTask = {
          id: taskId,
          title: trimmed,
          exam,
          subject,
          proposedBy: user.uid,
          acknowledgedBy: [...room.memberIds],
          completedBy: {},
          // Instant shared task — no approval needed!
          status: 'ACTIVE',
          dateKey: today,
          deadlineAt,
          linkedTestId: linkedTest?.id ?? null,
          linkedTestTitle: linkedTest?.title ?? null,
          removalRequests: [],
          createdAt: new Date().toISOString(),
        };

        // Double-check deterministic doc existence so 2 friends tapping simultaneously only add once
        if (linkedTest?.id) {
          const docSnap = await getDoc(doc(db, 'rooms', room.id, 'tasks', taskId));
          if (docSnap.exists()) {
            pushToast(`"${linkedTest.title}" is already in Squad Tasks.`, 'warning');
            return false;
          }
        }
        // Strip `id` because Firestore rules enforce strict keys().hasOnly(...) on tasks
        const { id: _dropId, ...firestoreTask } = task;
        void _dropId;
        await setDoc(doc(db, 'rooms', room.id, 'tasks', taskId), {
          ...firestoreTask,
          linkedTestId: safeTestSlug ? (linkedTest!.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128)) : null,
          subject: subject.trim().slice(0, 80) || 'Mixed Subjects',
          createdAt: serverTimestamp(),
        });
        await pushRoomNotification(
          room.id,
          'TASK_PROPOSAL',
          `${user.name.split(' ')[0]} added "${trimmed}" for today (due ${safeDeadlineTime}).`,
        );
        pushToast(`Added "${trimmed}" to Squad Tasks (due ${safeDeadlineTime}).`, 'success');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `rooms/${room.id}/tasks`);
        return false;
      } finally {
        pendingTaskKeysRef.current.delete(dedupeKey);
      }
    },
    [pushRoomNotification, pushToast, room, tasks, user],
  );

  const acknowledgeTask = useCallback(
    async (taskId: string) => {
      if (!user || !room) return;
      const existingTask = tasks.find((t) => t.id === taskId);
      if (!existingTask) return;
      const nextAck = Array.from(new Set([...existingTask.acknowledgedBy, user.uid]));
      const nextStatus = evaluateTaskStatus(nextAck, existingTask.completedBy, room.memberIds);

      try {
        await updateDoc(doc(db, 'rooms', room.id, 'tasks', taskId), {
          acknowledgedBy: nextAck,
          status: nextStatus,
        });
        pushToast('Task accepted.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}/tasks/${taskId}`);
      }
    },
    [pushToast, room, tasks, user],
  );

  const toggleTaskComplete = useCallback(
    async (taskId: string) => {
      if (!user || !room) return;
      const existingTask = tasks.find((t) => t.id === taskId);
      if (!existingTask) return;

      // Test-linked tasks can ONLY be completed by actually submitting the linked test
      if (existingTask.linkedTestId) {
        pushToast('Complete the linked test to finish this task automatically.', 'warning');
        return;
      }

      const nowIso = new Date().toISOString();
      const nextCompleted = { ...existingTask.completedBy };
      const markingDone = !nextCompleted[user.uid];
      if (markingDone) {
        nextCompleted[user.uid] = nowIso;
      } else {
        delete nextCompleted[user.uid];
      }
      const nextStatus = evaluateInstantTaskStatus(nextCompleted, room.memberIds);

      try {
        await updateDoc(doc(db, 'rooms', room.id, 'tasks', taskId), {
          [`completedBy.${user.uid}`]: markingDone ? nowIso : deleteField(),
          status: nextStatus,
        });
        if (markingDone) {
          await pushRoomNotification(
            room.id,
            'COMPLETION',
            `${user.name.split(' ')[0]} finished "${existingTask.title}".`,
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}/tasks/${taskId}`);
      }
    },
    [pushRoomNotification, pushToast, room, tasks, user],
  );

  const requestRemoveTask = useCallback(
    async (taskId: string) => {
      if (!user || !room) return;
      const existingTask = tasks.find((t) => t.id === taskId);
      if (!existingTask) return;
      const nextRequests = Array.from(new Set([...(existingTask.removalRequests || []), user.uid]));
      const everyoneAgreed = canRemoveIncompleteTask(
        { ...existingTask, removalRequests: nextRequests },
        room.memberIds,
      );

      try {
        if (everyoneAgreed) {
          await deleteDoc(doc(db, 'rooms', room.id, 'tasks', taskId));
          pushToast('Removed — everyone agreed.', 'success');
        } else {
          await updateDoc(doc(db, 'rooms', room.id, 'tasks', taskId), {
            removalRequests: nextRequests,
          });
          pushToast('Removal requested. Waiting for everyone else to confirm.', 'info');
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}/tasks/${taskId}`);
      }
    },
    [pushToast, room, tasks, user],
  );

  const nudgeMember = useCallback(
    async (toUid: string, contextLabel: string) => {
      if (!user || !room) return;
      const now = Date.now();
      const last = nudgeCooldownRef.current[toUid] || 0;
      if (now - last < 5000) {
        pushToast('Reminder already sent. Wait a few seconds before sending again.', 'info');
        return;
      }
      nudgeCooldownRef.current[toUid] = now;
      const friendName = room.members[toUid]?.name?.split(' ')[0] || 'your friend';
      const cleanLabel = contextLabel.trim().replace(/^finish\s+/i, '');
      const msg = `${user.name.split(' ')[0]} reminded ${friendName} to finish ${cleanLabel}.`;
      const outcome = await pushRoomNotification(room.id, 'NUDGE', msg, toUid);
      if (outcome && outcome.configured && outcome.sent === 0) {
        triggerTopAlert(
          `In-app reminder saved for ${friendName}`,
          `${friendName}'s phone is not registered for closed-app alerts yet.`,
          true,
        );
      } else {
        triggerTopAlert(`Reminder sent to ${friendName}`, msg, true);
      }
      showBrowserNotification('Aimbook Reminder', msg);
    },
    [pushRoomNotification, pushToast, room, triggerTopAlert, user],
  );

  const createTestPaper = useCallback(
    async (paper: TestPaper) => {
      if (!user || !room) return;
      try {
        await setDoc(doc(db, 'rooms', room.id, 'tests', paper.id), {
          title: paper.title.trim().slice(0, 160),
          source: paper.source,
          exam: paper.exam,
          subject: paper.subject.trim().slice(0, 80) || 'Mixed Subjects',
          durationSeconds: Math.max(60, Math.min(14400, Math.round(paper.durationSeconds))),
          marking: paper.marking,
          questions: paper.questions.slice(0, 150),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
        await pushRoomNotification(
          room.id,
          'TEST_PUBLISHED',
          `${user.name.split(' ')[0]} published "${paper.title}".`,
        );
        pushToast('Test published to squad room.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `rooms/${room.id}/tests/${paper.id}`);
      }
    },
    [pushRoomNotification, pushToast, room, user],
  );

  const buildChapterDrill = useCallback(
    async (params: {
      exam: ExamMode;
      subject: string;
      chapter: string;
      count: number;
      statementOnly: boolean;
    }): Promise<TestPaper> => {
      const targetExam = params.exam === 'AFCAT' ? 'AFCAT' : 'CDS';
      let pool = questionBank.filter((q) => q.exam === targetExam);
      if (params.subject !== 'All') {
        const bySubj = pool.filter((q) => q.subject === params.subject);
        if (bySubj.length > 0) pool = bySubj;
      }
      if (params.chapter !== 'All') {
        const byChap = pool.filter((q) => q.chapter === params.chapter);
        if (byChap.length > 0) pool = byChap;
      }
      if (params.statementOnly) {
        const st = pool.filter((q) => q.isStatementBased);
        if (st.length > 0) pool = st;
      }
      if (pool.length === 0) pool = questionBank;
      const chosen = pool.slice(0, Math.max(1, params.count));
      const paper: TestPaper = {
        id: `drill-${Date.now()}`,
        title: `${params.exam === 'AFCAT' ? 'AFCAT' : 'CDS'} ${
          params.chapter !== 'All' ? params.chapter : params.subject
        } Drill (${chosen.length} Qs)`,
        source: 'CHAPTER_DRILL',
        exam: params.exam,
        subject: params.subject === 'All' ? 'Mixed Subjects' : params.subject,
        durationSeconds: calculateAutoDurationSeconds(params.exam, chosen.length, params.subject),
        marking: getMarkingForTest(params.exam, params.subject),
        questions: chosen,
        createdBy: user?.uid || 'SYSTEM',
        createdAt: new Date().toISOString(),
      };
      await createTestPaper(paper);
      return paper;
    },
    [createTestPaper, questionBank, user?.uid],
  );

  const launchMistakeRetest = useCallback(async (): Promise<TestPaper | null> => {
    if (!user || retestBusyRef.current) return null;
    retestBusyRef.current = true;
    try {
      const wrongQuestions: Question[] = [];
      const seen = new Set<string>();
      const paperPool = new Map<string, TestPaper>();
      for (const test of tests) paperPool.set(test.id, test);
      for (const testId of Object.keys(attemptsByTest)) {
        if (paperPool.has(testId)) continue;
        const mockEntry = MOCK_CATALOG.find((m) => m.id === testId);
        if (mockEntry) {
          paperPool.set(testId, buildMockPaper(mockEntry));
          continue;
        }
        const topicEntry = TOPIC_PAPERS.find((p) => p.id === testId);
        if (topicEntry) {
          paperPool.set(testId, buildTopicPaper(topicEntry));
        }
      }
      for (const test of paperPool.values()) {
        const attempt = attemptsByTest[test.id]?.[user.uid];
        if (!attempt?.submitted) continue;
        test.questions.forEach((q, idx) => {
          const entry = attempt.answers[idx];
          if (entry && entry.selected !== null && entry.selected !== q.correctIndex && !seen.has(q.id)) {
            seen.add(q.id);
            wrongQuestions.push(q);
          }
        });
      }
      if (wrongQuestions.length === 0) {
        pushToast('No wrong questions to retry yet.', 'info');
        return null;
      }
      const mode = user.examMode;
      const paper: TestPaper = {
        id: `retest-${Date.now()}`,
        title: `Retry Wrong Qs (${wrongQuestions.length} Qs)`,
        source: 'CHAPTER_DRILL',
        exam: mode,
        subject: 'Mixed Subjects',
        durationSeconds: calculateAutoDurationSeconds(mode, wrongQuestions.length),
        marking: getMarkingForTest(mode, 'Mixed Subjects'),
        questions: wrongQuestions,
        createdBy: user.uid,
        createdAt: new Date().toISOString(),
      };
      await createTestPaper(paper);
      setActiveTest(paper);
      return paper;
    } finally {
      retestBusyRef.current = false;
    }
  }, [attemptsByTest, createTestPaper, pushToast, tests, user]);

  const startExam = useCallback((paper: TestPaper) => {
    setActiveResumeState(null);
    setActiveTest(paper);
  }, []);

  const resumePausedExam = useCallback(
    (testId: string) => {
      const saved = pausedAttempts[testId];
      if (!saved) return;
      setActiveResumeState(saved);
      setActiveTest(saved.paper);
    },
    [pausedAttempts],
  );

  const pauseAndExitExam = useCallback(
    (snapshot: PausedAttempt) => {
      const next = { ...pausedAttempts, [snapshot.testId]: snapshot };
      persistPaused(next);
      setActiveResumeState(null);
      setActiveTest(null);
      pushToast('Test paused and saved. Tap Resume anytime.', 'info');
    },
    [pausedAttempts, persistPaused, pushToast],
  );

  const clearPausedExam = useCallback(
    (testId: string) => {
      if (!pausedAttempts[testId]) return;
      const next = { ...pausedAttempts };
      delete next[testId];
      persistPaused(next);
    },
    [pausedAttempts, persistPaused],
  );

  const exitExam = useCallback(() => {
    setActiveResumeState(null);
    setActiveTest(null);
  }, []);

  const submitAttempt = useCallback(
    async (
      paper: TestPaper,
      answers: TestAttempt['answers'],
      timeTakenSeconds: number,
      tabSwitches: number,
    ) => {
      if (!user || !room) return;
      const summary = scoreAttempt(paper.questions, answers, paper.marking, paper.exam);
      const attempt: TestAttempt = {
        uid: user.uid,
        submitted: true,
        score: summary.score,
        accuracy: summary.accuracy,
        correctCount: summary.correctCount,
        wrongCount: summary.wrongCount,
        unattemptedCount: summary.unattemptedCount,
        timeTakenSeconds,
        tabSwitches,
        answers,
        submittedAt: new Date().toISOString(),
      };

      // Clear any saved paused state for this paper
      if (pausedAttempts[paper.id]) {
        const nextPaused = { ...pausedAttempts };
        delete nextPaused[paper.id];
        persistPaused(nextPaused);
      }

      // Automatically mark any task linked to this test as completed for this member
      const linkedTasks = tasks.filter((t) => t.linkedTestId === paper.id);

      try {
        // Ensure pre-filled mocks and topic sets have a room test doc so Results never vanish for any member
        if (!tests.some((t) => t.id === paper.id) && paper.questions.length > 0 && paper.questions.length <= 150) {
          try {
            await setDoc(doc(db, 'rooms', room.id, 'tests', paper.id), {
              title: paper.title.trim().slice(0, 160),
              source: paper.source,
              exam: paper.exam,
              subject: paper.subject.trim().slice(0, 80) || 'Mixed Subjects',
              durationSeconds: Math.max(60, Math.min(14400, Math.round(paper.durationSeconds))),
              marking: { correct: paper.marking.correct, wrong: paper.marking.wrong },
              questions: paper.questions.slice(0, 150).map((q) => {
                const cleanQ: Record<string, unknown> = {
                  id: q.id,
                  exam: q.exam,
                  subject: q.subject,
                  chapter: q.chapter,
                  yearTag: q.yearTag,
                  isStatementBased: Boolean(q.isStatementBased),
                  qText: q.qText,
                  options: q.options,
                  correctIndex: q.correctIndex,
                  explanation: q.explanation,
                };
                if (q.caQuarter !== undefined && q.caQuarter !== null) cleanQ.caQuarter = q.caQuarter;
                if (q.qTextHi) cleanQ.qTextHi = q.qTextHi;
                if (q.optionsHi) cleanQ.optionsHi = q.optionsHi;
                return cleanQ;
              }),
              createdBy: user.uid,
              createdAt: serverTimestamp(),
            });
          } catch {
            // Another member may have already created this test doc — safe to continue
          }
        }

        await setDoc(
          doc(db, 'rooms', room.id, 'tests', paper.id, 'attempts', user.uid),
          { ...attempt, submittedAt: serverTimestamp() },
        );
        const completedIso = new Date().toISOString();
        for (const lt of linkedTasks) {
          if (lt.completedBy[user.uid]) continue;
          const nextCompleted = { ...lt.completedBy, [user.uid]: completedIso };
          await updateDoc(doc(db, 'rooms', room.id, 'tasks', lt.id), {
            [`completedBy.${user.uid}`]: completedIso,
            status: evaluateInstantTaskStatus(nextCompleted, room.memberIds),
          });
        }
        setAttemptsByTest((prev) => ({
          ...prev,
          [paper.id]: { ...(prev[paper.id] || {}), [user.uid]: attempt },
        }));
        setSelectedCompareTestId(paper.id);
        setActiveResumeState(null);
        setActiveTest(null);
        await pushRoomNotification(
          room.id,
          'COMPLETION',
          `${user.name.split(' ')[0]} finished "${paper.title}".`,
        );
        pushToast('Test submitted. Results unlocked for finished Squad members.', 'success');
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `rooms/${room.id}/tests/${paper.id}/attempts/${user.uid}`,
        );
      }
    },
    [pausedAttempts, persistPaused, pushRoomNotification, pushToast, room, tasks, tests, user],
  );

  const addDoubtMessage = useCallback(
    async (
      testId: string,
      qIndex: number,
      text: string,
      kind: 'DOUBT' | 'REVERSE_EXPLAIN',
    ) => {
      if (!user || !room) return;
      const trimmed = text.trim().slice(0, 500);
      if (!trimmed) return;
      const key = `${testId}_${qIndex}`;
      const msg: DoubtMessage = {
        id: `d-${Date.now()}`,
        senderUid: user.uid,
        senderName: user.name,
        text: trimmed,
        kind,
        createdAt: new Date().toISOString(),
      };
      try {
        await setDoc(
          doc(db, 'rooms', room.id, 'doubts', key, 'messages', msg.id),
          {
            senderUid: msg.senderUid,
            senderName: msg.senderName,
            text: msg.text,
            kind: msg.kind,
            createdAt: serverTimestamp(),
          },
        );
        setDoubtsByKey((prev) => ({
          ...prev,
          [key]: [...(prev[key] || []), msg],
        }));
        pushToast(kind === 'REVERSE_EXPLAIN' ? 'Tip saved.' : 'Doubt posted.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `rooms/${room.id}/doubts/${key}/messages`);
      }
    },
    [pushToast, room, user],
  );

  const value = useMemo<AimbookContextValue>(
    () => ({
      authReady,
      firebaseUser,
      user,
      room,
      tasks,
      tests,
      questionBank,
      announcements,
      platformSettings,
      attemptsByTest,
      doubtsByKey,
      notifications,
      pausedAttempts,
      activeTest,
      activeResumeState,
      selectedCompareTestId,
      topAlert,
      toasts,
      authError,
      browserAuthPending,
      signInWithGoogle,
      cancelBrowserAuth,
      signOut,
      createRoom,
      joinRoomByCode,
      leaveRoomPermanently,
      setExamMode,
      updateNotifPrefs,
      registerDevicePush,
      updateUserProfile,
      proposeTask,
      isTestInTasks,
      loadDoubtsForTest,
      acknowledgeTask,
      toggleTaskComplete,
      requestRemoveTask,
      nudgeMember,
      createTestPaper,
      buildChapterDrill,
      launchMistakeRetest,
      startExam,
      resumePausedExam,
      pauseAndExitExam,
      clearPausedExam,
      exitExam,
      submitAttempt,
      addDoubtMessage,
      setSelectedCompareTestId,
      refreshCatalog,
      triggerTopAlert,
      dismissTopAlert,
      pushToast,
      dismissToast,
    }),
    [
      activeResumeState,
      activeTest,
      addDoubtMessage,
      announcements,
      attemptsByTest,
      authError,
      authReady,
      browserAuthPending,
      buildChapterDrill,
      cancelBrowserAuth,
      clearPausedExam,
      createRoom,
      createTestPaper,
      dismissToast,
      dismissTopAlert,
      doubtsByKey,
      exitExam,
      firebaseUser,
      isTestInTasks,
      joinRoomByCode,
      launchMistakeRetest,
      leaveRoomPermanently,
      loadDoubtsForTest,
      notifications,
      nudgeMember,
      pauseAndExitExam,
      pausedAttempts,
      platformSettings,
      proposeTask,
      pushToast,
      questionBank,
      refreshCatalog,
      registerDevicePush,
      requestRemoveTask,
      resumePausedExam,
      room,
      selectedCompareTestId,
      setExamMode,
      signInWithGoogle,
      signOut,
      startExam,
      submitAttempt,
      tasks,
      tests,
      toasts,
      toggleTaskComplete,
      topAlert,
      triggerTopAlert,
      updateNotifPrefs,
      updateUserProfile,
      user,
      acknowledgeTask,
    ],
  );

  return <AimbookContext.Provider value={value}>{children}</AimbookContext.Provider>;
}

export function useAimbook(): AimbookContextValue {
  const ctx = useContext(AimbookContext);
  if (!ctx) throw new Error('useAimbook must be used inside AimbookProvider');
  return ctx;
}
