import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { cert, getApps as getAdminApps, initializeApp as initializeAdminApp, type App as AdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getMessaging as getAdminMessaging } from 'firebase-admin/messaging';
import { createServer as createViteServer } from 'vite';
import { SEED_ANNOUNCEMENTS, SEED_QUESTIONS, SEED_TESTS } from './src/data/seedData';
import type {
  AdminAnnouncement,
  AppUpdateInfo,
  ExamMode,
  PlatformSettings,
  Question,
  TaskExam,
  TestPaper,
} from './src/types';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Session signing key (never written to .env.example or disk)
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

// Optional persisted store for server-managed catalog & salted admin hash (never plaintext password)
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'aimbook-store.json');

interface ClaimedAdminRecord {
  adminId: string;
  salt: string;
  passwordHash: string;
  claimedAt: string;
}

interface ServerStore {
  claimedAdmin: ClaimedAdminRecord | null;
  questions: Question[];
  tests: TestPaper[];
  announcements: AdminAnnouncement[];
  settings: PlatformSettings;
}

// Default Admin account (ID: "Admin") stored strictly as salted scrypt hash — never plaintext.
// Override anytime via ADMIN_ID and ADMIN_PASSWORD environment variables.
const DEFAULT_ADMIN_RECORD: ClaimedAdminRecord = {
  adminId: 'Admin',
  salt: '842214856eedb38a13ab8a965a3e7a62',
  passwordHash:
    '266a2fbe54daf1b3ecf53882e622b8fe3c143184cb4a6ee176850cb2a9fdc9a38db26162aad8821e7d7877f31561e2857789dd5db858393435a86a518ef44d73',
  claimedAt: '2026-12-26T00:00:00.000Z',
};

function defaultStore(): ServerStore {
  return {
    claimedAdmin: DEFAULT_ADMIN_RECORD,
    questions: SEED_QUESTIONS.map((q) => ({ ...q })),
    tests: SEED_TESTS.map((t) => ({ ...t })),
    announcements: SEED_ANNOUNCEMENTS.map((a) => ({ ...a })),
    settings: {
      appName: 'Aimbook',
      allowAiGeneration: true,
      dailyAiLimitPerRoom: 5,
      defaultExamMode: 'AFCAT',
      maintenanceBanner: '',
      appUpdate: {
        latestVersion: '1.0.0',
        latestVersionCode: 1,
        apkDownloadUrl: '',
        releaseNotes: '',
        forceUpdate: false,
      },
    },
  };
}

function normalizeExam(raw: unknown): ExamMode {
  if (typeof raw === 'string' && raw.toUpperCase().startsWith('CDS')) return 'CDS';
  return 'AFCAT';
}

function loadStore(): ServerStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as Partial<ServerStore>;
      const fallback = defaultStore();
      const tests = Array.isArray(raw.tests)
        ? raw.tests.map((t) => ({ ...t, exam: normalizeExam(t.exam) }))
        : fallback.tests;
      const settings: PlatformSettings = raw.settings
        ? {
            ...fallback.settings,
            ...raw.settings,
            defaultExamMode: normalizeExam(raw.settings.defaultExamMode),
            appUpdate: raw.settings.appUpdate
              ? {
                  latestVersion: raw.settings.appUpdate.latestVersion || '1.0.0',
                  latestVersionCode: Math.max(1, Math.round(Number(raw.settings.appUpdate.latestVersionCode) || 1)),
                  apkDownloadUrl: raw.settings.appUpdate.apkDownloadUrl || '',
                  releaseNotes: raw.settings.appUpdate.releaseNotes || '',
                  forceUpdate: Boolean(raw.settings.appUpdate.forceUpdate),
                  updatedAt: raw.settings.appUpdate.updatedAt,
                }
              : fallback.settings.appUpdate,
          }
        : fallback.settings;
      return {
        claimedAdmin: raw.claimedAdmin ?? DEFAULT_ADMIN_RECORD,
        questions: Array.isArray(raw.questions) ? raw.questions : fallback.questions,
        tests,
        announcements: Array.isArray(raw.announcements) ? raw.announcements : [],
        settings,
      };
    }
  } catch (err) {
    console.warn('Could not read existing store file; using defaults.', err);
  }
  return {
    ...defaultStore(),
    announcements: [],
  };
}

let store: ServerStore = loadStore();

function saveStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.warn('Unable to persist store file:', err);
  }
}

// --- Password hashing & token helpers ---
function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createAdminToken(adminId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: adminId, role: 'admin', exp: Date.now() + TOKEN_TTL_MS }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): { sub: string; role: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      role?: string;
      exp?: number;
    };
    if (decoded.role !== 'admin' || !decoded.sub || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    return { sub: decoded.sub, role: decoded.role };
  } catch {
    return null;
  }
}

function envAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_ID?.trim() && process.env.ADMIN_PASSWORD?.trim());
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const verified = token ? verifyAdminToken(token) : null;
  if (!verified) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  (req as Request & { adminId?: string }).adminId = verified.sub;
  next();
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function validateQuestionBody(body: Record<string, unknown>, existingId?: string): Question | string {
  const exam = body.exam === 'CDS' ? 'CDS' : body.exam === 'AFCAT' ? 'AFCAT' : null;
  if (!exam) return 'Exam must be AFCAT or CDS.';
  const subject = sanitizeString(body.subject, 80);
  const chapter = sanitizeString(body.chapter, 120);
  const yearTag = sanitizeString(body.yearTag, 40) || `${exam}-2025`;
  const qText = sanitizeString(body.qText, 2000);
  const explanation = sanitizeString(body.explanation, 2000);
  if (!subject || !chapter || !qText) return 'Subject, chapter, and question text are required.';

  if (!Array.isArray(body.options) || body.options.length !== 4) {
    return 'Exactly 4 options are required.';
  }
  const options = body.options.map((o) => sanitizeString(o, 400)) as [string, string, string, string];
  if (options.some((o) => !o)) return 'All 4 options must be non-empty.';

  const correctIndex = Number(body.correctIndex);
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
    return 'Correct option index must be between 0 and 3.';
  }

  const qTextHi = sanitizeString(body.qTextHi, 2000) || undefined;
  let optionsHi: [string, string, string, string] | undefined;
  if (Array.isArray(body.optionsHi) && body.optionsHi.length === 4) {
    const mapped = body.optionsHi.map((o) => sanitizeString(o, 400));
    if (mapped.every(Boolean)) {
      optionsHi = mapped as [string, string, string, string];
    }
  }

  return {
    id: existingId || `q-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    exam,
    subject,
    chapter,
    yearTag,
    isStatementBased: Boolean(body.isStatementBased),
    caQuarter: sanitizeString(body.caQuarter, 20) || null,
    qText,
    qTextHi,
    options,
    optionsHi,
    correctIndex,
    explanation: explanation || 'Review the core concept and option elimination strategy.',
  };
}

// --- Gemini AI Client (Server-Side Only) ---
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// --- Firebase Admin Push Client (Server-Side Only) ---
let cachedAdminApp: AdminApp | null | undefined;
let cachedFirestoreDbId: string | null = null;
const pushCooldownMap = new Map<string, number>();

function getFirebaseDatabaseId(): string {
  if (cachedFirestoreDbId) return cachedFirestoreDbId;
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf-8');
    const parsed = JSON.parse(raw) as { firestoreDatabaseId?: string };
    cachedFirestoreDbId = parsed.firestoreDatabaseId || '(default)';
  } catch {
    cachedFirestoreDbId = '(default)';
  }
  return cachedFirestoreDbId;
}

function getFirebaseAdmin(): {
  auth: ReturnType<typeof getAdminAuth>;
  db: ReturnType<typeof getAdminFirestore>;
  messaging: ReturnType<typeof getAdminMessaging>;
} | null {
  if (cachedAdminApp === undefined) {
    const existing = getAdminApps();
    if (existing.length > 0) {
      cachedAdminApp = existing[0];
    } else {
      const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
      if (!rawJson) {
        cachedAdminApp = null;
      } else {
        try {
          const serviceAccount = JSON.parse(rawJson);
          cachedAdminApp = initializeAdminApp({
            credential: cert(serviceAccount),
            projectId: serviceAccount.project_id,
          });
        } catch (err) {
          console.error('Invalid FIREBASE_SERVICE_ACCOUNT_JSON:', err instanceof Error ? err.message : err);
          cachedAdminApp = null;
        }
      }
    }
  }
  if (!cachedAdminApp) return null;
  const dbId = getFirebaseDatabaseId();
  return {
    auth: getAdminAuth(cachedAdminApp),
    db: dbId === '(default)' ? getAdminFirestore(cachedAdminApp) : getAdminFirestore(cachedAdminApp, dbId),
    messaging: getAdminMessaging(cachedAdminApp),
  };
}

const VALID_PUSH_TYPES = new Set(['NUDGE', 'COMPLETION', 'TASK_PROPOSAL', 'TEST_PUBLISHED']);

const PREF_BY_PUSH_TYPE: Record<string, 'nudge' | 'completion' | 'taskProposal'> = {
  NUDGE: 'nudge',
  COMPLETION: 'completion',
  TASK_PROPOSAL: 'taskProposal',
  TEST_PUBLISHED: 'taskProposal',
};

function isSafePushId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

async function startServer() {
  const app = express();

  const allowedOrigins = new Set<string>([
    'https://aimbook.ai.studio',
    'https://localhost',
    'capacitor://localhost',
    'http://localhost',
    'http://localhost:3000',
  ]);
  const appUrlEnv = process.env.APP_URL?.trim();
  if (appUrlEnv) {
    try {
      allowedOrigins.add(new URL(appUrlEnv).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    } else if (req.method === 'OPTIONS') {
      res.status(403).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // --- Public Catalog Endpoints ---
  app.get('/api/catalog/bootstrap', (_req, res) => {
    res.json({
      questions: store.questions,
      tests: store.tests,
      announcements: store.announcements.filter((a) => a.active),
      settings: store.settings,
    });
  });

  // --- Admin Auth Endpoints ---
  app.get('/api/admin/status', (_req, res) => {
    const envConfigured = envAdminConfigured();
    res.json({
      envConfigured,
      claimed: Boolean(store.claimedAdmin),
      requiresSetup: !envConfigured && !store.claimedAdmin,
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    if (envAdminConfigured()) {
      res.status(409).json({ error: 'Admin credentials are managed by environment secrets.' });
      return;
    }
    if (store.claimedAdmin) {
      res.status(409).json({ error: 'Admin account has already been claimed. Please sign in.' });
      return;
    }
    const adminId = sanitizeString(req.body?.adminId, 64);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (adminId.length < 3) {
      res.status(400).json({ error: 'Admin ID must be at least 3 characters.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
      return;
    }
    const { salt, hash } = hashPassword(password);
    store.claimedAdmin = {
      adminId,
      salt,
      passwordHash: hash,
      claimedAt: new Date().toISOString(),
    };
    saveStore();
    const token = createAdminToken(adminId);
    res.status(201).json({ token, adminId });
  });

  app.post('/api/admin/login', (req, res) => {
    const adminId = sanitizeString(req.body?.adminId, 64);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!adminId || !password) {
      res.status(400).json({ error: 'Enter both Admin ID and password.' });
      return;
    }

    if (envAdminConfigured()) {
      const envId = process.env.ADMIN_ID!.trim();
      const envPw = process.env.ADMIN_PASSWORD!.trim();
      if (safeEqual(adminId, envId) && safeEqual(password, envPw)) {
        res.json({ token: createAdminToken(envId), adminId: envId });
        return;
      }
      res.status(401).json({ error: 'Invalid Admin ID or password.' });
      return;
    }

    if (!store.claimedAdmin) {
      res.status(409).json({ error: 'No admin account has been configured yet. Complete first-run setup first.' });
      return;
    }
    const { hash } = hashPassword(password, store.claimedAdmin.salt);
    if (
      safeEqual(adminId, store.claimedAdmin.adminId) &&
      safeEqual(hash, store.claimedAdmin.passwordHash)
    ) {
      res.json({ token: createAdminToken(store.claimedAdmin.adminId), adminId: store.claimedAdmin.adminId });
      return;
    }
    res.status(401).json({ error: 'Invalid Admin ID or password.' });
  });

  app.get('/api/admin/me', requireAdmin, (req, res) => {
    const adminId = (req as Request & { adminId?: string }).adminId || 'admin';
    res.json({ adminId, authenticated: true });
  });

  // --- Protected Admin Management Routes ---
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    res.json({
      questions: store.questions,
      tests: store.tests,
      announcements: store.announcements,
      settings: store.settings,
    });
  });

  app.post('/api/admin/questions', requireAdmin, (req, res) => {
    const result = validateQuestionBody(req.body || {});
    if (typeof result === 'string') {
      res.status(400).json({ error: result });
      return;
    }
    store.questions = [result, ...store.questions];
    saveStore();
    res.status(201).json(result);
  });

  app.put('/api/admin/questions/:id', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 128);
    const idx = store.questions.findIndex((q) => q.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    const result = validateQuestionBody(req.body || {}, id);
    if (typeof result === 'string') {
      res.status(400).json({ error: result });
      return;
    }
    store.questions[idx] = result;
    saveStore();
    res.json(result);
  });

  app.delete('/api/admin/questions/:id', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 128);
    const before = store.questions.length;
    store.questions = store.questions.filter((q) => q.id !== id);
    if (store.questions.length === before) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    saveStore();
    res.json({ deleted: true, id });
  });

  app.post('/api/admin/tests', requireAdmin, (req, res) => {
    const title = sanitizeString(req.body?.title, 160);
    const subject = sanitizeString(req.body?.subject, 80) || 'Mixed Subjects';
    const rawExam = sanitizeString(req.body?.exam, 20);
    const exam: ExamMode = normalizeExam(rawExam);
    const source =
      req.body?.source === 'FULL_MOCK' ||
      req.body?.source === 'PYQ' ||
      req.body?.source === 'CHAPTER_DRILL' ||
      req.body?.source === 'DAILY_AI'
        ? req.body.source
        : 'ADMIN';
    const questionIds = Array.isArray(req.body?.questionIds) ? req.body.questionIds : [];
    const customQuestions = Array.isArray(req.body?.questions) ? req.body.questions : [];

    let selected: Question[] = [];
    if (customQuestions.length > 0) {
      for (const rawQ of customQuestions) {
        const valid = validateQuestionBody(rawQ);
        if (typeof valid !== 'string') selected.push(valid);
      }
    } else if (questionIds.length > 0) {
      selected = store.questions.filter((q) => questionIds.includes(q.id));
    }

    if (!title) {
      res.status(400).json({ error: 'Test title is required.' });
      return;
    }
    if (selected.length === 0) {
      res.status(400).json({ error: 'Select at least one valid question for the test.' });
      return;
    }

    const durationSeconds = Math.max(
      60,
      Number(req.body?.durationSeconds) || Math.round(selected.length * (exam === 'AFCAT' ? 72 : 60)),
    );
    const marking =
      exam === 'AFCAT'
        ? { correct: 3, wrong: -1 }
        : subject.toLowerCase().includes('math')
          ? { correct: 1, wrong: -0.33 }
          : { correct: 0.83, wrong: -0.27 };

    const paper: TestPaper = {
      id: `test-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      title,
      source,
      exam,
      subject,
      durationSeconds,
      marking,
      questions: selected,
      createdBy: 'ADMIN',
      createdAt: new Date().toISOString(),
    };
    store.tests = [paper, ...store.tests];
    saveStore();
    res.status(201).json(paper);
  });

  app.delete('/api/admin/tests/:id', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 128);
    const before = store.tests.length;
    store.tests = store.tests.filter((t) => t.id !== id);
    if (store.tests.length === before) {
      res.status(404).json({ error: 'Test not found.' });
      return;
    }
    saveStore();
    res.json({ deleted: true, id });
  });

  // Bulk import official PYQ paper JSON (adds verified questions + publishes full paper)
  app.post('/api/admin/import-pyq', requireAdmin, (req, res) => {
    const title = sanitizeString(req.body?.title, 160);
    const exam: ExamMode = normalizeExam(sanitizeString(req.body?.exam, 20));
    const subject = sanitizeString(req.body?.subject, 80) || (exam === 'AFCAT' ? 'Mixed Subjects' : 'GS');
    const yearTag = sanitizeString(req.body?.yearTag, 40) || `${exam}-PYQ`;
    const rawQuestions = Array.isArray(req.body?.questions) ? req.body.questions : [];

    if (!title) {
      res.status(400).json({ error: 'Paper title is required.' });
      return;
    }
    if (rawQuestions.length === 0) {
      res.status(400).json({ error: 'Provide a non-empty JSON array of official PYQ questions.' });
      return;
    }

    const validQuestions: Question[] = [];
    for (const rawQ of rawQuestions.slice(0, 150)) {
      const normalized = validateQuestionBody({
        ...(rawQ as Record<string, unknown>),
        exam: (rawQ as Record<string, unknown>).exam || exam,
        subject: (rawQ as Record<string, unknown>).subject || subject,
        yearTag: (rawQ as Record<string, unknown>).yearTag || yearTag,
      });
      if (typeof normalized !== 'string') {
        validQuestions.push(normalized);
      }
    }

    if (validQuestions.length === 0) {
      res.status(400).json({ error: 'No valid questions found. Each item needs qText, options (4), correctIndex (0-3), subject, chapter.' });
      return;
    }

    const marking =
      exam === 'AFCAT'
        ? { correct: 3, wrong: -1 }
        : subject.toLowerCase().includes('math')
          ? { correct: 1, wrong: -0.33 }
          : { correct: 0.83, wrong: -0.27 };

    const durationSeconds = Math.max(
      60,
      Number(req.body?.durationSeconds) || Math.round(validQuestions.length * (exam === 'AFCAT' ? 72 : 60)),
    );

    const paper: TestPaper = {
      id: `pyq-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      title,
      source: 'PYQ',
      exam,
      subject,
      durationSeconds,
      marking,
      questions: validQuestions,
      createdBy: 'ADMIN',
      createdAt: new Date().toISOString(),
    };

    store.questions = [...validQuestions, ...store.questions];
    store.tests = [paper, ...store.tests];
    saveStore();
    res.status(201).json({ paper, importedCount: validQuestions.length });
  });

  app.post('/api/admin/announcements', requireAdmin, (req, res) => {
    const title = sanitizeString(req.body?.title, 120);
    const message = sanitizeString(req.body?.message, 400);
    const exam: TaskExam =
      req.body?.exam === 'AFCAT' || req.body?.exam === 'CDS' ? req.body.exam : 'BOTH';
    if (!title || !message) {
      res.status(400).json({ error: 'Title and message are required.' });
      return;
    }
    const item: AdminAnnouncement = {
      id: `ann-${Date.now()}`,
      title,
      message,
      exam,
      active: Boolean(req.body?.active ?? true),
      createdAt: new Date().toISOString(),
    };
    store.announcements = [item, ...store.announcements];
    saveStore();
    res.status(201).json(item);
  });

  app.put('/api/admin/announcements/:id', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 128);
    const item = store.announcements.find((a) => a.id === id);
    if (!item) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }
    if (typeof req.body?.active === 'boolean') item.active = req.body.active;
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      item.title = sanitizeString(req.body.title, 120);
    }
    if (typeof req.body?.message === 'string' && req.body.message.trim()) {
      item.message = sanitizeString(req.body.message, 400);
    }
    if (req.body?.exam === 'AFCAT' || req.body?.exam === 'CDS' || req.body?.exam === 'BOTH') {
      item.exam = req.body.exam;
    }
    saveStore();
    res.json(item);
  });

  app.delete('/api/admin/announcements/:id', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 128);
    store.announcements = store.announcements.filter((a) => a.id !== id);
    saveStore();
    res.json({ deleted: true, id });
  });

  app.get('/api/app/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const current = store.settings.appUpdate ?? {
      latestVersion: '1.0.0',
      latestVersionCode: 1,
      apkDownloadUrl: '',
      releaseNotes: '',
      forceUpdate: false,
    };
    res.json(current);
  });

  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const rawUpdate = (req.body?.appUpdate && typeof req.body.appUpdate === 'object'
      ? req.body.appUpdate
      : {}) as Partial<AppUpdateInfo>;
    const rawUrl = sanitizeString(rawUpdate.apkDownloadUrl, 500);
    if (rawUrl) {
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'https:') {
          res.status(400).json({ error: 'APK download link must start with https://' });
          return;
        }
      } catch {
        res.status(400).json({ error: 'Enter a valid HTTPS APK download link.' });
        return;
      }
    }

    const appUpdate: AppUpdateInfo = {
      latestVersion: sanitizeString(rawUpdate.latestVersion, 32) || store.settings.appUpdate?.latestVersion || '1.0.0',
      latestVersionCode: Math.max(1, Math.min(99999, Math.round(Number(rawUpdate.latestVersionCode) || 1))),
      apkDownloadUrl: rawUrl,
      releaseNotes: sanitizeString(rawUpdate.releaseNotes, 400),
      forceUpdate: Boolean(rawUpdate.forceUpdate),
      updatedAt: new Date().toISOString(),
    };

    const next: PlatformSettings = {
      appName: sanitizeString(req.body?.appName, 40) || 'Aimbook',
      allowAiGeneration: Boolean(req.body?.allowAiGeneration ?? store.settings.allowAiGeneration),
      dailyAiLimitPerRoom: Math.min(25, Math.max(1, Number(req.body?.dailyAiLimitPerRoom) || 5)),
      defaultExamMode: normalizeExam(req.body?.defaultExamMode),
      maintenanceBanner: sanitizeString(req.body?.maintenanceBanner, 240),
      appUpdate,
    };
    store.settings = next;
    saveStore();
    res.json(next);
  });

  // --- AI Test Creator (Server-Side Gemini Interactions API) ---
  app.post('/api/ai/generate-test', async (req, res) => {
    if (!store.settings.allowAiGeneration) {
      res.status(403).json({ error: 'AI test creation is currently turned off by the admin.' });
      return;
    }
    const modeRaw = sanitizeString(req.body?.mode, 20).toUpperCase();
    const mode =
      modeRaw === 'TOPIC' || modeRaw === 'SUBJECT' || modeRaw === 'CHAPTER' || modeRaw === 'PYQ' || modeRaw === 'NOTES'
        ? modeRaw
        : 'TOPIC';
    const subject = sanitizeString(req.body?.subject, 80) || 'GA';
    const chapterOrTopic = sanitizeString(req.body?.chapterOrTopic, 200);
    const pyqYears = sanitizeString(req.body?.pyqYears, 40) || '2022–2026';
    const notes = sanitizeString(req.body?.notes, 5000);
    const exam: ExamMode = normalizeExam(sanitizeString(req.body?.exam, 20));
    const count = Math.min(30, Math.max(3, Math.round(Number(req.body?.count) || 10)));
    const statementBased = Boolean(req.body?.statementBased);

    if (mode === 'NOTES' && notes.length < 6) {
      res.status(400).json({ error: 'Please paste some study notes first.' });
      return;
    }
    if ((mode === 'TOPIC' || mode === 'CHAPTER') && chapterOrTopic.length < 2 && notes.length < 4) {
      res.status(400).json({ error: 'Please enter a topic or chapter name.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not set on the server. Add GEMINI_API_KEY in Secrets to create AI tests.',
      });
      return;
    }

    const pyqExamples = store.questions
      .filter((q) => q.exam === exam && q.subject.toLowerCase().includes(subject.toLowerCase().split(' ')[0]))
      .slice(0, 3);

    const exampleText = pyqExamples.length
      ? pyqExamples.map((q) => `Sample (${q.yearTag}): ${q.qText} | Options: ${q.options.join(' / ')}`).join('\n')
      : `Match standard ${exam} written exam level and question style.`;

    const bilingualInstruction =
      exam === 'CDS' && !subject.toLowerCase().includes('english')
        ? 'Also populate qTextHi and optionsHi (4 Hindi strings) for CDS bilingual support.'
        : 'Leave qTextHi omitted.';

    const focusLine =
      mode === 'NOTES'
        ? `Source study notes:\n${notes}`
        : mode === 'SUBJECT'
          ? `Create a mixed full-subject test covering important ${subject} chapters from ${exam} PYQs (${pyqYears}).${notes ? `\nExtra focus:\n${notes}` : ''}`
          : mode === 'PYQ'
            ? `Create fresh PYQ-style questions modeled strictly after ${exam} ${pyqYears} previous year papers in ${subject}${chapterOrTopic ? ` (focus: ${chapterOrTopic})` : ''}.${notes ? `\nExtra focus:\n${notes}` : ''}`
            : `Create focused questions on ${mode === 'CHAPTER' ? 'chapter' : 'topic'}: "${chapterOrTopic || subject}" in ${subject} modeled after ${exam} PYQs (${pyqYears}).${notes ? `\nExtra notes:\n${notes}` : ''}`;

    const generateBatch = async (batchCount: number, batchLabel: string) => {
      const prompt = [
        `Return ${batchCount} REAL, authentic previous-year exam questions (PYQs) from actual ${exam} written exam papers (${pyqYears}).${batchLabel ? ` (${batchLabel})` : ''}`,
        'STRICT RULE: Do NOT invent imaginary facts or random filler. Every question must be an actual memory-based or official PYQ style question repeatedly tested by UPSC CDS / IAF AFCAT.',
        `Subject: ${subject}. Mode: ${mode}.`,
        statementBased
          ? 'Use authentic UPSC CDS Statement 1 / Statement 2 format.'
          : 'Keep questions concise, factual, and accurately tagged with the exact exam year (e.g., AFCAT 2024 S1, CDS 2025-I).',
        focusLine,
        `Reference PYQs from our bank:\n${exampleText}`,
        bilingualInstruction,
        'Ensure every question has exactly 4 distinct options, one verified correctIndex (0-3), and a crisp 1-2 line explanation with shortcut when useful.',
      ].join('\n\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are an experienced Indian defence written exam paper setter for AFCAT and UPSC CDS. Return crisp, accurate MCQs in valid JSON only.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    chapter: { type: 'string' },
                    isStatementBased: { type: 'boolean' },
                    qText: { type: 'string' },
                    qTextHi: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    optionsHi: { type: 'array', items: { type: 'string' } },
                    correctIndex: { type: 'integer' },
                    explanation: { type: 'string' },
                  },
                  required: ['chapter', 'isStatementBased', 'qText', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['title', 'questions'],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '{}';
      return JSON.parse(rawText) as {
        title?: string;
        questions?: Array<Record<string, unknown>>;
      };
    };

    try {
      const batches =
        count > 15
          ? await Promise.all([
              generateBatch(Math.ceil(count / 2), 'Set A — cover core concepts'),
              generateBatch(Math.floor(count / 2), 'Set B — cover distinct subtopics and traps, do not repeat Set A'),
            ])
          : [await generateBatch(count, '')];

      const builtQuestions: Question[] = [];
      let titleFromAi = '';
      for (const parsed of batches) {
        if (!titleFromAi && parsed.title) titleFromAi = parsed.title;
        for (const item of parsed.questions || []) {
          const opts =
            Array.isArray(item.options) && item.options.length === 4
              ? (item.options.map((o) => String(o)) as [string, string, string, string])
              : null;
          if (!opts || typeof item.qText !== 'string') continue;
          const cIdx = Number(item.correctIndex);
          builtQuestions.push({
            id: `ai-${Date.now()}-${builtQuestions.length}`,
            exam,
            subject,
            chapter: sanitizeString(item.chapter, 100) || chapterOrTopic || subject,
            yearTag: mode === 'PYQ' ? `PYQ ${pyqYears}` : 'AI Daily',
            isStatementBased: Boolean(item.isStatementBased),
            caQuarter: '2026-Q4',
            qText: sanitizeString(item.qText, 2000),
            qTextHi: typeof item.qTextHi === 'string' && item.qTextHi.trim() ? item.qTextHi.trim() : undefined,
            options: opts,
            optionsHi:
              Array.isArray(item.optionsHi) && item.optionsHi.length === 4
                ? (item.optionsHi.map((o) => String(o)) as [string, string, string, string])
                : undefined,
            correctIndex: Number.isInteger(cIdx) && cIdx >= 0 && cIdx <= 3 ? cIdx : 0,
            explanation: sanitizeString(item.explanation, 1500) || 'Check the core concept in your notes.',
          });
        }
      }

      if (builtQuestions.length === 0) {
        res.status(502).json({ error: 'AI returned an empty question set. Try another topic or add more detail.' });
        return;
      }

      const finalQuestions = builtQuestions.slice(0, count);
      const marking =
        exam === 'AFCAT'
          ? { correct: 3, wrong: -1 }
          : subject.toLowerCase().includes('math')
            ? { correct: 1, wrong: -0.33 }
            : { correct: 0.83, wrong: -0.27 };

      const durationSeconds = Math.max(
        60,
        Math.round(finalQuestions.length * (exam === 'AFCAT' ? 72 : subject.toLowerCase().includes('math') ? 72 : 60)),
      );

      const fallbackTitle = chapterOrTopic
        ? `${exam} ${subject}: ${chapterOrTopic}`
        : `${exam} ${subject} ${mode === 'PYQ' ? 'PYQ Set' : 'AI Test'}`;

      const testPaper: TestPaper = {
        id: `test-ai-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        title: sanitizeString(titleFromAi, 140) || fallbackTitle,
        source: 'DAILY_AI',
        exam,
        subject,
        durationSeconds,
        marking,
        questions: finalQuestions,
        createdBy: 'AI',
        createdAt: new Date().toISOString(),
      };

      res.json(testPaper);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gemini request failed.';
      console.error('AI test generation error:', msg);
      res.status(502).json({ error: msg });
    }
  });

  // --- Background Push Notification Endpoints (Swiggy/Zomato-style FCM alerts) ---
  app.get('/api/push/status', (_req, res) => {
    res.json({ configured: Boolean(getFirebaseAdmin()) });
  });

  app.post('/api/push/send', async (req, res) => {
    const admin = getFirebaseAdmin();
    if (!admin) {
      res.json({ configured: false, sent: 0, failed: 0 });
      return;
    }

    const authHeader = req.headers.authorization;
    const idToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    let callerUid: string;
    try {
      const decoded = await admin.auth.verifyIdToken(idToken);
      callerUid = decoded.uid;
    } catch {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const roomId = body.roomId;
    const type = typeof body.type === 'string' ? body.type : '';
    const title = sanitizeString(body.title, 80) || 'Aimbook';
    const message = sanitizeString(body.message, 280);
    const toUidRaw = body.toUid;

    if (!isSafePushId(roomId) || !VALID_PUSH_TYPES.has(type) || !message) {
      res.status(400).json({ error: 'Invalid notification payload.' });
      return;
    }
    if (toUidRaw !== undefined && toUidRaw !== null && !isSafePushId(toUidRaw)) {
      res.status(400).json({ error: 'Invalid recipient.' });
      return;
    }

    const targetUid = typeof toUidRaw === 'string' ? toUidRaw : null;
    if (targetUid && type === 'NUDGE') {
      const key = `${callerUid}:${targetUid}`;
      const now = Date.now();
      const last = pushCooldownMap.get(key) || 0;
      if (now - last < 4000) {
        res.status(429).json({ error: 'Please wait a few seconds before reminding again.' });
        return;
      }
      pushCooldownMap.set(key, now);
    }

    try {
      const roomSnap = await admin.db.collection('rooms').doc(roomId).get();
      if (!roomSnap.exists) {
        res.status(404).json({ error: 'Room not found.' });
        return;
      }
      const memberIds = Array.isArray(roomSnap.data()?.memberIds)
        ? (roomSnap.data()!.memberIds as string[])
        : [];
      if (!memberIds.includes(callerUid)) {
        res.status(403).json({ error: 'Not a member of this room.' });
        return;
      }

      const recipientUids = targetUid
        ? memberIds.filter((uid) => uid === targetUid && uid !== callerUid)
        : memberIds.filter((uid) => uid !== callerUid);

      if (recipientUids.length === 0) {
        res.json({ configured: true, sent: 0, failed: 0 });
        return;
      }

      const prefKey = PREF_BY_PUSH_TYPE[type] || 'nudge';
      const tokenEntries: Array<{ uid: string; token: string }> = [];
      const seenTokens = new Set<string>();

      const userSnaps = await Promise.all(
        recipientUids.map((uid) => admin.db.collection('users').doc(uid).get()),
      );
      for (const snap of userSnaps) {
        if (!snap.exists) continue;
        const data = snap.data() || {};
        const prefs = (data.notifPrefs && typeof data.notifPrefs === 'object'
          ? data.notifPrefs
          : {}) as Record<string, unknown>;
        if (prefs[prefKey] === false) continue;
        const tokens = Array.isArray(data.fcmTokens) ? data.fcmTokens : [];
        for (const t of tokens) {
          if (typeof t === 'string' && t.length > 20 && !seenTokens.has(t)) {
            seenTokens.add(t);
            tokenEntries.push({ uid: snap.id, token: t });
          }
        }
      }

      if (tokenEntries.length === 0) {
        res.json({ configured: true, sent: 0, failed: 0 });
        return;
      }

      const sendResult = await admin.messaging.sendEachForMulticast({
        tokens: tokenEntries.map((e) => e.token),
        notification: {
          title,
          body: message,
        },
        data: {
          roomId,
          type,
          title,
          body: message,
        },
        android: {
          priority: 'high',
          notification: {
            channelId: 'aimbook_reminders',
            sound: 'default',
            defaultVibrateTimings: true,
            visibility: 'public',
            icon: 'ic_stat_aimbook',
            color: '#1D4ED8',
            tag: type,
          },
        },
        apns: {
          payload: {
            aps: {
              alert: { title, body: message },
              sound: 'default',
              badge: 1,
            },
          },
        },
        webpush: {
          headers: { Urgency: 'high' },
          notification: {
            title,
            body: message,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: type,
            renotify: true,
            vibrate: [200, 100, 200],
          },
        },
      });

      // Automatically prune dead/unregistered device tokens
      const staleByUid = new Map<string, string[]>();
      sendResult.responses.forEach((resp, idx) => {
        if (!resp.success && resp.error) {
          const code = resp.error.code;
          if (
            code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token'
          ) {
            const entry = tokenEntries[idx];
            const list = staleByUid.get(entry.uid) || [];
            list.push(entry.token);
            staleByUid.set(entry.uid, list);
          }
        }
      });

      if (staleByUid.size > 0) {
        await Promise.all(
          Array.from(staleByUid.entries()).map(([uid, badTokens]) =>
            admin.db
              .collection('users')
              .doc(uid)
              .update({ fcmTokens: FieldValue.arrayRemove(...badTokens) })
              .catch(() => {}),
          ),
        );
      }

      res.json({
        configured: true,
        sent: sendResult.successCount,
        failed: sendResult.failureCount,
      });
    } catch (err) {
      console.error('Push send error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Could not dispatch push notification.' });
    }
  });

  // --- Vite Middleware / Static Serving ---
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aimbook server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Aimbook server:', err);
  process.exit(1);
});
