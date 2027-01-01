export type ExamMode = 'AFCAT' | 'CDS';
export type TaskExam = 'AFCAT' | 'CDS' | 'BOTH';
export type TaskStatus = 'PROPOSED' | 'ACTIVE' | 'DONE';
export type TestSource = 'DAILY_AI' | 'FULL_MOCK' | 'PYQ' | 'CHAPTER_DRILL' | 'ADMIN';
export type MockTrack = 'AFCAT' | 'CDS_ENG' | 'CDS_MATH' | 'CDS_GS';
export type ConfidenceTag = 'S' | '50' | '?';
export type LanguageMode = 'EN' | 'HI';
export type ExamViewMode = 'CBT' | 'OMR';
export type NavTab = 'home' | 'mocks' | 'tests' | 'compare' | 'settings' | 'admin';

export interface NotifPrefs {
  nudge: boolean;
  completion: boolean;
  taskProposal: boolean;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  photoURL: string;
  activeRoomId: string | null;
  examMode: ExamMode;
  notifPrefs: NotifPrefs;
}

export interface RoomMemberInfo {
  name: string;
  photoURL: string;
}

export interface Room {
  id: string;
  name: string;
  inviteCode: string;
  memberIds: string[];
  members: Record<string, RoomMemberInfo>;
  sharedStreak: number;
  createdAt: string;
  lastActivityAt: string;
}

export interface RoomTask {
  id: string;
  title: string;
  exam: TaskExam;
  subject: string;
  proposedBy: string;
  acknowledgedBy: string[];
  completedBy: Record<string, string>;
  status: TaskStatus;
  dateKey: string;
  deadlineAt?: string;
  linkedTestId?: string | null;
  linkedTestTitle?: string | null;
  videoUrl?: string | null;
  videoCaption?: string | null;
  notes?: string | null;
  removalRequests?: string[];
  createdAt: string;
}

export interface Question {
  id: string;
  exam: 'AFCAT' | 'CDS';
  subject: string;
  chapter: string;
  yearTag: string;
  isStatementBased: boolean;
  caQuarter: string | null;
  qText: string;
  qTextHi?: string;
  options: [string, string, string, string];
  optionsHi?: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export interface MarkingScheme {
  correct: number;
  wrong: number;
}

export interface TestPaper {
  id: string;
  title: string;
  source: TestSource;
  exam: ExamMode;
  subject: string;
  durationSeconds: number;
  marking: MarkingScheme;
  questions: Question[];
  createdBy: string;
  createdAt: string;
}

export interface MockCatalogEntry {
  id: string;
  track: MockTrack;
  number: number;
  title: string;
  exam: ExamMode;
  subject: string;
  questionCount: number;
  totalMarks: number;
  durationSeconds: number;
  marking: MarkingScheme;
}

export interface AnswerEntry {
  selected: number | null;
  markedForReview?: boolean;
  visited?: boolean;
  timeSec: number;
  tag?: ConfidenceTag;
  eliminatedOptions?: number[];
}

export interface TestAttempt {
  uid: string;
  submitted: boolean;
  score: number;
  accuracy: number;
  correctCount: number;
  wrongCount: number;
  unattemptedCount: number;
  timeTakenSeconds: number;
  tabSwitches: number;
  answers: Record<number, AnswerEntry>;
  submittedAt?: string;
}

export interface PausedAttempt {
  testId: string;
  paper: TestPaper;
  answers: Record<number, AnswerEntry>;
  currentIdx: number;
  remainingSec: number;
  tabSwitches: number;
  pausedAt: string;
}

export interface TopicPaperEntry {
  id: string;
  exam: ExamMode;
  subject: string;
  topic: string;
  paperNumber: number;
  title: string;
  questionCount: number;
  durationSeconds: number;
  marking: MarkingScheme;
}

export interface DoubtMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  kind: 'DOUBT' | 'REVERSE_EXPLAIN';
  createdAt: string;
}

export interface RoomNotification {
  id: string;
  type: 'NUDGE' | 'COMPLETION' | 'TASK_PROPOSAL' | 'TEST_PUBLISHED';
  fromUid: string;
  fromName: string;
  toUid?: string | null;
  message: string;
  createdAt: string;
}

export interface AdminAnnouncement {
  id: string;
  title: string;
  message: string;
  exam: TaskExam;
  active: boolean;
  createdAt: string;
}

export interface AppUpdateInfo {
  latestVersion: string;
  latestVersionCode: number;
  apkDownloadUrl: string;
  releaseNotes: string;
  forceUpdate: boolean;
  updatedAt?: string;
}

export interface PlatformSettings {
  appName: string;
  allowAiGeneration: boolean;
  dailyAiLimitPerRoom: number;
  defaultExamMode: ExamMode;
  maintenanceBanner: string;
  appUpdate?: AppUpdateInfo;
}
