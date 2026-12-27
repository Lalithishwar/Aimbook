import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArrowLeft,
  FileText,
  LogOut,
  Megaphone,
  Plus,
  Settings as SettingsIcon,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAimbook } from '../context/AimbookContext';
import { apiUrl } from '../utils/apiBase';
import type {
  AdminAnnouncement,
  ExamMode,
  PlatformSettings,
  Question,
  TaskExam,
  TestPaper,
  TestSource,
} from '../types';

interface AdminStatus {
  envConfigured: boolean;
  claimed: boolean;
  requiresSetup: boolean;
}

interface AdminProps {
  onBack?: () => void;
}

export function Admin({ onBack }: AdminProps) {
  const { refreshCatalog, pushToast } = useAimbook();

  // Admin Bearer token kept strictly in React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [adminIdDisplay, setAdminIdDisplay] = useState<string>('');
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [section, setSection] = useState<'questions' | 'import' | 'tests' | 'announcements' | 'settings'>('questions');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [tests, setTests] = useState<TestPaper[]>([]);
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);

  const [impTitle, setImpTitle] = useState('');
  const [impExam, setImpExam] = useState<ExamMode>('AFCAT');
  const [impSubject, setImpSubject] = useState('All Subjects');
  const [impYearTag, setImpYearTag] = useState('AFCAT-2025-S1');
  const [impJson, setImpJson] = useState('');
  const [impLoading, setImpLoading] = useState(false);
  const [impStatus, setImpStatus] = useState<string | null>(null);

  const [qExam, setQExam] = useState<'AFCAT' | 'CDS'>('AFCAT');
  const [qSubject, setQSubject] = useState('Maths');
  const [qChapter, setQChapter] = useState('');
  const [qYearTag, setQYearTag] = useState('AFCAT-2026-S1');
  const [qStatement, setQStatement] = useState(false);
  const [qText, setQText] = useState('');
  const [qTextHi, setQTextHi] = useState('');
  const [qOpts, setQOpts] = useState<[string, string, string, string]>(['', '', '', '']);
  const [qCorrect, setQCorrect] = useState(0);
  const [qExp, setQExp] = useState('');

  const [tTitle, setTTitle] = useState('');
  const [tExam, setTExam] = useState<ExamMode>('AFCAT');
  const [tSubject, setTSubject] = useState('Mixed Subjects');
  const [tSource, setTSource] = useState<TestSource>('FULL_MOCK');
  const [tSelectedQIds, setTSelectedQIds] = useState<string[]>([]);

  const [aTitle, setATitle] = useState('');
  const [aMsg, setAMsg] = useState('');
  const [aExam, setAExam] = useState<TaskExam>('BOTH');

  const [qBusy, setQBusy] = useState(false);
  const [tBusy, setTBusy] = useState(false);
  const [aBusy, setABusy] = useState(false);
  const [sBusy, setSBusy] = useState(false);

  useEffect(() => {
    void fetch(apiUrl('/api/admin/status'))
      .then((r) => r.json())
      .then((d: AdminStatus) => setStatus(d))
      .catch(() => setStatus({ envConfigured: false, claimed: false, requiresSetup: true }));
  }, []);

  const loadOverview = async (bearer: string) => {
    try {
      const res = await fetch(apiUrl('/api/admin/overview'), {
        headers: { Authorization: `Bearer ${bearer}` },
      });
      if (!res.ok) {
        setToken(null);
        return;
      }
      const data = await res.json();
      setQuestions(data.questions || []);
      setTests(data.tests || []);
      setAnnouncements(data.announcements || []);
      setSettings(data.settings || null);
    } catch {
      pushToast('Could not load admin data. Check your connection and try again.', 'error');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthErr(null);
    const endpoint = status?.requiresSetup ? '/api/admin/claim' : '/api/admin/login';
    try {
      const res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId: loginId.trim(), password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthErr(data?.error || 'Authentication failed.');
        return;
      }
      setToken(data.token);
      setAdminIdDisplay(data.adminId);
      setLoginPassword('');
      setStatus((prev) => (prev ? { ...prev, claimed: true, requiresSetup: false } : prev));
      await loadOverview(data.token);
      pushToast(`Signed in to Aimbook Admin as ${data.adminId}.`, 'success');
    } catch {
      setAuthErr(
        Capacitor.isNativePlatform()
          ? 'Could not reach the Aimbook server. Make sure the app is published and your phone is online.'
          : 'Network error while contacting admin server.',
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || qBusy) return;
    setQBusy(true);
    try {
      const res = await fetch(apiUrl('/api/admin/questions'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          exam: qExam,
          subject: qSubject,
          chapter: qChapter,
          yearTag: qYearTag,
          isStatementBased: qStatement,
          qText,
          qTextHi: qTextHi.trim() || undefined,
          options: qOpts,
          correctIndex: qCorrect,
          explanation: qExp,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data?.error || 'Could not add question.', 'error');
        return;
      }
      setQuestions((prev) => [data, ...prev]);
      setQChapter('');
      setQText('');
      setQTextHi('');
      setQOpts(['', '', '', '']);
      setQExp('');
      await refreshCatalog();
      pushToast('Question added to Aimbook bank.', 'success');
    } catch {
      pushToast('Network error while adding question.', 'error');
    } finally {
      setQBusy(false);
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    if (!token) return;
    try {
      const res = await fetch(apiUrl(`/api/admin/questions/${encodeURIComponent(id)}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      await refreshCatalog();
      pushToast('Question removed.', 'info');
    } catch {
      pushToast('Network error while removing question.', 'error');
    }
  };

  const handlePublishTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || tBusy) return;
    setTBusy(true);
    try {
      const res = await fetch(apiUrl('/api/admin/tests'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: tTitle,
          exam: tExam,
          subject: tSubject,
          source: tSource,
          questionIds: tSelectedQIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data?.error || 'Could not publish test.', 'error');
        return;
      }
      setTests((prev) => [data, ...prev]);
      setTTitle('');
      setTSelectedQIds([]);
      await refreshCatalog();
      pushToast('Test published to global catalog.', 'success');
    } catch {
      pushToast('Network error while publishing test.', 'error');
    } finally {
      setTBusy(false);
    }
  };

  const handleDeleteTest = async (id: string) => {
    if (!token) return;
    try {
      const res = await fetch(apiUrl(`/api/admin/tests/${encodeURIComponent(id)}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      setTests((prev) => prev.filter((t) => t.id !== id));
      await refreshCatalog();
      pushToast('Test removed.', 'info');
    } catch {
      pushToast('Network error while removing test.', 'error');
    }
  };

  const handleAddAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || aBusy) return;
    setABusy(true);
    try {
      const res = await fetch(apiUrl('/api/admin/announcements'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ title: aTitle, message: aMsg, exam: aExam, active: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data?.error || 'Could not publish announcement.', 'error');
        return;
      }
      setAnnouncements((prev) => [data, ...prev]);
      setATitle('');
      setAMsg('');
      await refreshCatalog();
      pushToast('Announcement published.', 'success');
    } catch {
      pushToast('Network error while posting announcement.', 'error');
    } finally {
      setABusy(false);
    }
  };

  const handleToggleAnnouncement = async (item: AdminAnnouncement) => {
    if (!token) return;
    try {
      const res = await fetch(apiUrl(`/api/admin/announcements/${encodeURIComponent(item.id)}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ active: !item.active }),
      });
      if (!res.ok) return;
      const updated = await res.json();
      setAnnouncements((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      await refreshCatalog();
    } catch {
      pushToast('Network error while updating announcement.', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !settings || sBusy) return;
    setSBusy(true);
    try {
      const res = await fetch(apiUrl('/api/admin/settings'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(settings),
      });
      if (!res.ok) {
        pushToast('Failed to update settings.', 'error');
        return;
      }
      const updated = await res.json();
      setSettings(updated);
      await refreshCatalog();
      pushToast('Platform settings saved.', 'success');
    } catch {
      pushToast('Network error while saving settings.', 'error');
    } finally {
      setSBusy(false);
    }
  };

  const handleImportPyq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setImpStatus(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(impJson);
    } catch {
      setImpStatus('Invalid JSON. Paste a JSON array of questions.');
      return;
    }
    const questionsArray = Array.isArray(parsed)
      ? parsed
      : (parsed as { questions?: unknown[] })?.questions;
    if (!Array.isArray(questionsArray) || questionsArray.length === 0) {
      setImpStatus('Paste a non-empty JSON array of question objects.');
      return;
    }
    setImpLoading(true);
    try {
      const res = await fetch(apiUrl('/api/admin/import-pyq'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: impTitle.trim(),
          exam: impExam,
          subject: impSubject.trim(),
          yearTag: impYearTag.trim(),
          questions: questionsArray,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImpStatus(data?.error || 'Could not import paper.');
        return;
      }
      if (data.paper) setTests((prev) => [data.paper, ...prev]);
      setImpStatus(`Imported ${data.importedCount} official PYQ questions and published "${data.paper?.title}".`);
      setImpTitle('');
      setImpJson('');
      await loadOverview(token);
      await refreshCatalog();
      pushToast(`Published ${data.importedCount} PYQs.`, 'success');
    } catch {
      setImpStatus('Network error while importing PYQ paper.');
    } finally {
      setImpLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="max-w-md mx-auto py-8 sm:py-14">
        <div className="bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-2.5 text-slate-900">
            <Shield className="w-5 h-5 text-[#1D4ED8]" aria-hidden="true" />
            <h1 className="text-xl font-bold tracking-tight">
              {status?.requiresSetup ? 'Claim Admin Access' : 'Aimbook Admin Login'}
            </h1>
          </div>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            {status?.requiresSetup
              ? 'First-run setup: choose your Admin ID and password (minimum 8 characters). This locks permanently once set, or set ADMIN_ID and ADMIN_PASSWORD in Settings → Secrets.'
              : 'Sign in with your specific Admin ID and password to manage questions, tests, announcements, and platform rules.'}
          </p>

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-id-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Admin ID
              </label>
              <input
                id="admin-id-input"
                type="text"
                autoComplete="username"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="Enter Admin ID"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="admin-password-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Admin Password
              </label>
              <input
                id="admin-password-input"
                type="password"
                autoComplete={status?.requiresSetup ? 'new-password' : 'current-password'}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder={status?.requiresSetup ? 'Minimum 8 characters' : 'Enter password'}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
              />
            </div>

            {authErr && (
              <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {authErr}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {authLoading
                ? 'Verifying...'
                : status?.requiresSetup
                  ? 'Set Admin Credentials & Enter'
                  : 'Sign In to Admin Console'}
            </button>
          </form>

          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mt-5 w-full text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Return to Aimbook
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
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
          <p className="text-xs font-medium text-[#1D4ED8]">Signed in as {adminIdDisplay}</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1">
            Aimbook Admin Console
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Import official PYQ papers, manage questions, publish tests, and configure platform rules.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setToken(null);
            setAdminIdDisplay('');
            pushToast('Signed out of Admin Console.', 'info');
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          Lock Admin Session
        </button>
      </section>

      <nav className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg w-fit">
        {(
          [
            ['questions', 'Question Bank', FileText],
            ['import', 'Import Official PYQs', Upload],
            ['tests', 'Tests & Mocks', Plus],
            ['announcements', 'Announcements', Megaphone],
            ['settings', 'Platform Settings', SettingsIcon],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap ${
              section === id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>

      {section === 'import' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleImportPyq} className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Import Official PYQ Paper (JSON)</h2>
              <p className="text-xs text-slate-500 mt-1">
                Paste exact extracted questions from any official AFCAT or CDS past paper (up to 150 Qs per upload). It publishes immediately to your global bank and Tests list.
              </p>
            </div>

            <div>
              <label htmlFor="imp-title" className="block text-xs font-medium text-slate-700 mb-1">
                Paper Title
              </label>
              <input
                id="imp-title"
                type="text"
                required
                value={impTitle}
                onChange={(e) => setImpTitle(e.target.value)}
                placeholder="e.g., AFCAT 1 2025 Shift 1 (Official PYQ)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="imp-exam" className="block text-xs font-medium text-slate-700 mb-1">Exam</label>
                <select
                  id="imp-exam"
                  value={impExam}
                  onChange={(e) => setImpExam(e.target.value as ExamMode)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="AFCAT">AFCAT</option>
                  <option value="CDS">CDS</option>
                </select>
              </div>
              <div>
                <label htmlFor="imp-subject" className="block text-xs font-medium text-slate-700 mb-1">Default Subject</label>
                <input
                  id="imp-subject"
                  type="text"
                  value={impSubject}
                  onChange={(e) => setImpSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="imp-year" className="block text-xs font-medium text-slate-700 mb-1">Year Tag</label>
                <input
                  id="imp-year"
                  type="text"
                  value={impYearTag}
                  onChange={(e) => setImpYearTag(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="imp-json" className="block text-xs font-medium text-slate-700 mb-1">
                Questions JSON Array
              </label>
              <textarea
                id="imp-json"
                rows={10}
                required
                value={impJson}
                onChange={(e) => setImpJson(e.target.value)}
                placeholder={`[\n  {\n    "subject": "English",\n    "chapter": "Idioms & Phrases",\n    "qText": "Meaning of ...",\n    "options": ["A", "B", "C", "D"],\n    "correctIndex": 1,\n    "explanation": "Short reason"\n  }\n]`}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>

            {impStatus && (
              <p role="status" className="text-xs px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800">
                {impStatus}
              </p>
            )}

            <button
              type="submit"
              disabled={impLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              {impLoading ? 'Importing...' : 'Import & Publish Paper'}
            </button>
          </form>

          <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-3 text-xs text-slate-600">
            <h3 className="text-sm font-semibold text-slate-900">Expected Question Format</h3>
            <p>Each object in the JSON array supports:</p>
            <ul className="list-disc list-inside space-y-1">
              <li><code className="font-mono text-slate-900">subject</code> — e.g. English, GA, Maths, Reasoning, GS</li>
              <li><code className="font-mono text-slate-900">chapter</code> — topic/chapter name</li>
              <li><code className="font-mono text-slate-900">qText</code> — exact question text (optional <code className="font-mono">qTextHi</code>)</li>
              <li><code className="font-mono text-slate-900">options</code> — array of 4 strings (optional <code className="font-mono">optionsHi</code>)</li>
              <li><code className="font-mono text-slate-900">correctIndex</code> — 0, 1, 2, or 3</li>
              <li><code className="font-mono text-slate-900">explanation</code> — short solution or trick</li>
            </ul>
          </aside>
        </div>
      )}

      {section === 'questions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleAddQuestion} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Add Question to Bank</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="aq-exam" className="block text-xs font-medium text-slate-700 mb-1">Exam</label>
                <select
                  id="aq-exam"
                  value={qExam}
                  onChange={(e) => setQExam(e.target.value as 'AFCAT' | 'CDS')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="AFCAT">AFCAT</option>
                  <option value="CDS">CDS</option>
                </select>
              </div>
              <div>
                <label htmlFor="aq-year" className="block text-xs font-medium text-slate-700 mb-1">Year Tag</label>
                <input
                  id="aq-year"
                  type="text"
                  value={qYearTag}
                  onChange={(e) => setQYearTag(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="aq-subject" className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                <input
                  id="aq-subject"
                  type="text"
                  value={qSubject}
                  onChange={(e) => setQSubject(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="aq-chapter" className="block text-xs font-medium text-slate-700 mb-1">Chapter</label>
                <input
                  id="aq-chapter"
                  type="text"
                  value={qChapter}
                  onChange={(e) => setQChapter(e.target.value)}
                  placeholder="e.g., Percentages"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={qStatement}
                onChange={(e) => setQStatement(e.target.checked)}
                className="rounded border-slate-300"
              />
              Statement-based question (CDS GK filter)
            </label>
            <div>
              <label htmlFor="aq-text" className="block text-xs font-medium text-slate-700 mb-1">Question (English)</label>
              <textarea
                id="aq-text"
                rows={3}
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            {qExam === 'CDS' && (
              <div>
                <label htmlFor="aq-text-hi" className="block text-xs font-medium text-slate-700 mb-1">Question (Hindi, optional)</label>
                <textarea
                  id="aq-text-hi"
                  rows={2}
                  value={qTextHi}
                  onChange={(e) => setQTextHi(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div className="space-y-2">
              {qOpts.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correct-opt"
                    aria-label={`Mark option ${idx + 1} as correct`}
                    checked={qCorrect === idx}
                    onChange={() => setQCorrect(idx)}
                  />
                  <input
                    type="text"
                    required
                    value={opt}
                    onChange={(e) => {
                      const next = [...qOpts] as [string, string, string, string];
                      next[idx] = e.target.value;
                      setQOpts(next);
                    }}
                    placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                    className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              ))}
            </div>
            <div>
              <label htmlFor="aq-exp" className="block text-xs font-medium text-slate-700 mb-1">Explanation / Shortcut</label>
              <textarea
                id="aq-exp"
                rows={2}
                value={qExp}
                onChange={(e) => setQExp(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={qBusy}
              className="w-full py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              {qBusy ? 'Saving...' : 'Save Question to Bank'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            <div className="px-5 py-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Stored Questions ({questions.length})</h2>
            </div>
            <div className="max-h-[620px] overflow-y-auto divide-y divide-slate-100">
              {questions.map((q) => (
                <div key={q.id} className="px-5 py-4 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {q.exam} · {q.subject} · {q.chapter} · {q.yearTag}
                      {q.isStatementBased ? ' · Statement' : ''}
                    </p>
                    <p className="mt-1 text-sm text-slate-900 line-clamp-2">{q.qText}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete question ${q.id}`}
                    onClick={() => void handleDeleteQuestion(q.id)}
                    className="p-2 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'tests' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={handlePublishTest} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Publish New Test</h2>
            <div>
              <label htmlFor="at-title" className="block text-xs font-medium text-slate-700 mb-1">Test Title</label>
              <input
                id="at-title"
                type="text"
                required
                value={tTitle}
                onChange={(e) => setTTitle(e.target.value)}
                placeholder="e.g., AFCAT Full Mock #07"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="at-exam" className="block text-xs font-medium text-slate-700 mb-1">Exam</label>
                <select
                  id="at-exam"
                  value={tExam}
                  onChange={(e) => setTExam(e.target.value as ExamMode)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="AFCAT">AFCAT</option>
                  <option value="CDS">CDS</option>
                </select>
              </div>
              <div>
                <label htmlFor="at-source" className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  id="at-source"
                  value={tSource}
                  onChange={(e) => setTSource(e.target.value as TestSource)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="FULL_MOCK">Full Mock</option>
                  <option value="PYQ">PYQ</option>
                  <option value="CHAPTER_DRILL">Chapter Drill</option>
                  <option value="DAILY_AI">Daily AI</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="at-subject" className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <input
                id="at-subject"
                type="text"
                value={tSubject}
                onChange={(e) => setTSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">
                Select questions ({tSelectedQIds.length} selected)
              </p>
              <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {questions.map((q) => {
                  const checked = tSelectedQIds.includes(q.id);
                  return (
                    <label key={q.id} className="px-3 py-2 flex items-start gap-2 text-xs cursor-pointer hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setTSelectedQIds((prev) =>
                            checked ? prev.filter((id) => id !== q.id) : [...prev, q.id],
                          )
                        }
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span className="text-slate-800 line-clamp-1">
                        [{q.exam}] {q.chapter}: {q.qText}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
            <button
              type="submit"
              disabled={tBusy}
              className="w-full py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              {tBusy ? 'Publishing...' : 'Publish Test to Aimbook'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            <div className="px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">Published Tests ({tests.length})</h2>
            </div>
            {tests.map((t) => (
              <div key={t.id} className="px-5 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-900">{t.title}</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {t.exam} · {t.source} · {t.questions.length} Qs
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Delete test ${t.title}`}
                  onClick={() => void handleDeleteTest(t.id)}
                  className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleAddAnnouncement} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Broadcast Notice</h2>
            <div>
              <label htmlFor="ann-title" className="block text-xs font-medium text-slate-700 mb-1">Headline</label>
              <input
                id="ann-title"
                type="text"
                required
                value={aTitle}
                onChange={(e) => setATitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ann-msg" className="block text-xs font-medium text-slate-700 mb-1">Message</label>
              <textarea
                id="ann-msg"
                rows={3}
                required
                value={aMsg}
                onChange={(e) => setAMsg(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ann-exam" className="block text-xs font-medium text-slate-700 mb-1">Target Audience</label>
              <select
                id="ann-exam"
                value={aExam}
                onChange={(e) => setAExam(e.target.value as TaskExam)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="BOTH">All (AFCAT &amp; CDS)</option>
                <option value="AFCAT">AFCAT</option>
                <option value="CDS">CDS</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={aBusy}
              className="w-full py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              {aBusy ? 'Posting...' : 'Post Announcement'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            <div className="px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">Active &amp; Archived Notices</h2>
            </div>
            {announcements.map((a) => (
              <div key={a.id} className="px-5 py-4 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{a.title}</p>
                  <p className="text-xs text-slate-600 mt-1">{a.message}</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {a.exam} · {a.active ? 'Visible on Home' : 'Hidden'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleAnnouncement(a)}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0"
                >
                  {a.active ? 'Hide' : 'Show'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'settings' && settings && (
        <form onSubmit={handleSaveSettings} className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h2 className="text-base font-semibold text-slate-900">Global App Configuration</h2>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900">Allow AI Test Creator</p>
              <p className="text-xs text-slate-500">Let Squads create fresh tests from topics, chapters, or PYQs.</p>
            </div>
            <input
              type="checkbox"
              checked={settings.allowAiGeneration}
              onChange={(e) => setSettings({ ...settings, allowAiGeneration: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300"
            />
          </label>
          <div>
            <label htmlFor="ps-limit" className="block text-xs font-medium text-slate-700 mb-1">
              Daily AI Generation Limit per Room
            </label>
            <input
              id="ps-limit"
              type="number"
              min={1}
              max={25}
              value={settings.dailyAiLimitPerRoom}
              onChange={(e) =>
                setSettings({ ...settings, dailyAiLimitPerRoom: Number(e.target.value) })
              }
              className="w-32 px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="ps-banner" className="block text-xs font-medium text-slate-700 mb-1">
              Maintenance Banner (optional)
            </label>
            <input
              id="ps-banner"
              type="text"
              value={settings.maintenanceBanner}
              onChange={(e) => setSettings({ ...settings, maintenanceBanner: e.target.value })}
              placeholder="Leave blank when running normally"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Android App Update Prompt</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                When you publish a newer APK (e.g., on GitHub Releases), set the version and link below. Every installed phone will see an Update Available button automatically.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="upd-ver" className="block text-xs font-medium text-slate-700 mb-1">
                  Latest Version
                </label>
                <input
                  id="upd-ver"
                  type="text"
                  value={settings.appUpdate?.latestVersion || '1.0.0'}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      appUpdate: {
                        latestVersion: e.target.value,
                        latestVersionCode: settings.appUpdate?.latestVersionCode || 1,
                        apkDownloadUrl: settings.appUpdate?.apkDownloadUrl || '',
                        releaseNotes: settings.appUpdate?.releaseNotes || '',
                        forceUpdate: Boolean(settings.appUpdate?.forceUpdate),
                      },
                    })
                  }
                  placeholder="1.1.0"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="upd-code" className="block text-xs font-medium text-slate-700 mb-1">
                  Build Number (Version Code)
                </label>
                <input
                  id="upd-code"
                  type="number"
                  min={1}
                  max={99999}
                  value={settings.appUpdate?.latestVersionCode || 1}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      appUpdate: {
                        latestVersion: settings.appUpdate?.latestVersion || '1.0.0',
                        latestVersionCode: Number(e.target.value) || 1,
                        apkDownloadUrl: settings.appUpdate?.apkDownloadUrl || '',
                        releaseNotes: settings.appUpdate?.releaseNotes || '',
                        forceUpdate: Boolean(settings.appUpdate?.forceUpdate),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label htmlFor="upd-url" className="block text-xs font-medium text-slate-700 mb-1">
                Direct APK Download URL (HTTPS)
              </label>
              <input
                id="upd-url"
                type="url"
                value={settings.appUpdate?.apkDownloadUrl || ''}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    appUpdate: {
                      latestVersion: settings.appUpdate?.latestVersion || '1.0.0',
                      latestVersionCode: settings.appUpdate?.latestVersionCode || 1,
                      apkDownloadUrl: e.target.value,
                      releaseNotes: settings.appUpdate?.releaseNotes || '',
                      forceUpdate: Boolean(settings.appUpdate?.forceUpdate),
                    },
                  })
                }
                placeholder="https://github.com/Lalithishwar/Aimbook/releases/latest/download/Aimbook.apk"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="upd-notes" className="block text-xs font-medium text-slate-700 mb-1">
                What&apos;s New Notes
              </label>
              <textarea
                id="upd-notes"
                rows={2}
                value={settings.appUpdate?.releaseNotes || ''}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    appUpdate: {
                      latestVersion: settings.appUpdate?.latestVersion || '1.0.0',
                      latestVersionCode: settings.appUpdate?.latestVersionCode || 1,
                      apkDownloadUrl: settings.appUpdate?.apkDownloadUrl || '',
                      releaseNotes: e.target.value,
                      forceUpdate: Boolean(settings.appUpdate?.forceUpdate),
                    },
                  })
                }
                placeholder="Fixed room joining and added lock-screen reminders."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900">Require Update</p>
                <p className="text-xs text-slate-500">Hides the Later button so everyone updates right away.</p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(settings.appUpdate?.forceUpdate)}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    appUpdate: {
                      latestVersion: settings.appUpdate?.latestVersion || '1.0.0',
                      latestVersionCode: settings.appUpdate?.latestVersionCode || 1,
                      apkDownloadUrl: settings.appUpdate?.apkDownloadUrl || '',
                      releaseNotes: settings.appUpdate?.releaseNotes || '',
                      forceUpdate: e.target.checked,
                    },
                  })
                }
                className="w-4 h-4 rounded border-slate-300"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={sBusy}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
          >
            {sBusy ? 'Saving...' : 'Save Settings'}
          </button>
        </form>
      )}
    </div>
  );
}
