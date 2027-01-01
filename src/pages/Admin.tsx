import { useCallback, useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Cloud,
  Eye,
  EyeOff,
  FileText,
  LogOut,
  Megaphone,
  Pencil,
  Plus,
  Search,
  Settings as SettingsIcon,
  Shield,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  APP_VERSION_CODE,
  DEFAULT_APK_DOWNLOAD_URL,
} from '../config/appVersion';
import { useAimbook } from '../context/AimbookContext';
import { db } from '../firebase/config';
import { apiUrl } from '../utils/apiBase';
import {
  calculateAutoDurationSeconds,
  formatTimer,
  getMarkingForTest,
} from '../utils/examEngine';
import type {
  AdminAnnouncement,
  ExamMode,
  PlatformSettings,
  Question,
  TaskExam,
  TestPaper,
  TestSource,
} from '../types';

const ADMIN_EMAIL = 'lalitsingh3005@gmail.com';

interface AdminStatus {
  envConfigured: boolean;
  claimed: boolean;
  requiresSetup: boolean;
}

interface AdminRoomSummary {
  id: string;
  name: string;
  inviteCode: string;
  memberCount: number;
  memberNames: string[];
  sharedStreak: number;
  lastActivityAt: string;
}

interface AdminProps {
  onBack?: () => void;
}

function toSafeFirestoreId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `${fallbackPrefix}-${Date.now()}`;
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function formatDateLabel(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function Admin({ onBack }: AdminProps) {
  const { firebaseUser, refreshCatalog, pushToast } = useAimbook();
  const isGoogleAdmin = firebaseUser?.email?.toLowerCase() === ADMIN_EMAIL;

  // Admin Bearer token kept strictly in React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [adminIdDisplay, setAdminIdDisplay] = useState<string>('');
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [section, setSection] = useState<
    'questions' | 'import' | 'tests' | 'announcements' | 'rooms' | 'settings'
  >('questions');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [tests, setTests] = useState<TestPaper[]>([]);
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([]);
  const [roomsList, setRoomsList] = useState<AdminRoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [cloudSynced, setCloudSynced] = useState(false);

  // Filters
  const [qSearch, setQSearch] = useState('');
  const [qFilterExam, setQFilterExam] = useState<'ALL' | 'AFCAT' | 'CDS'>('ALL');
  const [tPickerSearch, setTPickerSearch] = useState('');
  const [annFilter, setAnnFilter] = useState<'ALL' | 'VISIBLE' | 'HIDDEN'>('ALL');

  // PYQ Import form
  const [impTitle, setImpTitle] = useState('');
  const [impExam, setImpExam] = useState<ExamMode>('AFCAT');
  const [impSubject, setImpSubject] = useState('All Subjects');
  const [impYearTag, setImpYearTag] = useState('AFCAT-2025-S1');
  const [impJson, setImpJson] = useState('');
  const [impLoading, setImpLoading] = useState(false);
  const [impStatus, setImpStatus] = useState<string | null>(null);

  // Question create/edit form
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [qExam, setQExam] = useState<'AFCAT' | 'CDS'>('AFCAT');
  const [qSubject, setQSubject] = useState('Maths');
  const [qChapter, setQChapter] = useState('');
  const [qYearTag, setQYearTag] = useState('AFCAT-2025-S1');
  const [qStatement, setQStatement] = useState(false);
  const [qText, setQText] = useState('');
  const [qTextHi, setQTextHi] = useState('');
  const [qOpts, setQOpts] = useState<[string, string, string, string]>(['', '', '', '']);
  const [qCorrect, setQCorrect] = useState(0);
  const [qExp, setQExp] = useState('');

  // Test builder form
  const [tTitle, setTTitle] = useState('');
  const [tExam, setTExam] = useState<ExamMode>('AFCAT');
  const [tSubject, setTSubject] = useState('Mixed Subjects');
  const [tSource, setTSource] = useState<TestSource>('FULL_MOCK');
  const [tSelectedQIds, setTSelectedQIds] = useState<string[]>([]);

  // Announcement create/edit form
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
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

  const loadFirestoreAnnouncements = useCallback(async (): Promise<AdminAnnouncement[] | null> => {
    if (!isGoogleAdmin) return null;
    try {
      const snap = await getDocs(query(collection(db, 'announcements'), limit(50)));
      const list: AdminAnnouncement[] = snap.docs
        .map((aDoc) => {
          const d = aDoc.data();
          return {
            id: aDoc.id,
            title: String(d.title || ''),
            message: String(d.message || ''),
            exam: (d.exam === 'AFCAT' || d.exam === 'CDS' ? d.exam : 'BOTH') as TaskExam,
            active: Boolean(d.active),
            createdAt: toIso(d.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setCloudSynced(true);
      return list;
    } catch {
      return null;
    }
  }, [isGoogleAdmin]);

  const loadRooms = useCallback(async () => {
    if (!isGoogleAdmin) return;
    setRoomsLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'rooms'), limit(50)));
      const list: AdminRoomSummary[] = snap.docs
        .map((rDoc) => {
          const d = rDoc.data();
          const membersMap =
            d.members && typeof d.members === 'object'
              ? (d.members as Record<string, { name?: string }>)
              : {};
          const memberIds = Array.isArray(d.memberIds) ? (d.memberIds as string[]) : [];
          return {
            id: rDoc.id,
            name: String(d.name || 'Squad Room'),
            inviteCode: String(d.inviteCode || '—'),
            memberCount: memberIds.length,
            memberNames: memberIds.map((uid) => membersMap[uid]?.name?.split(' ')[0] || 'Member'),
            sharedStreak: Number(d.sharedStreak || 0),
            lastActivityAt: toIso(d.lastActivityAt),
          };
        })
        .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
      setRoomsList(list);
    } catch {
      pushToast('Could not load Squad rooms from Firestore.', 'error');
    } finally {
      setRoomsLoading(false);
    }
  }, [isGoogleAdmin, pushToast]);

  const loadOverview = useCallback(
    async (bearer: string) => {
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

        // Merge Firestore platformConfig/global (when signed in as Google Admin) and always pre-fill the APK link if empty
        let resolvedSettings: PlatformSettings | null = data.settings || null;
        if (isGoogleAdmin) {
          try {
            const cfgSnap = await getDoc(doc(db, 'platformConfig', 'global'));
            if (cfgSnap.exists()) {
              const d = cfgSnap.data();
              resolvedSettings = {
                appName: String(d.appName || resolvedSettings?.appName || 'Aimbook'),
                allowAiGeneration: d.allowAiGeneration !== false,
                dailyAiLimitPerRoom: Number(d.dailyAiLimitPerRoom || 5),
                defaultExamMode: d.defaultExamMode === 'CDS' ? 'CDS' : 'AFCAT',
                maintenanceBanner: String(d.maintenanceBanner || ''),
                appUpdate:
                  d.appUpdate && typeof d.appUpdate === 'object'
                    ? (d.appUpdate as PlatformSettings['appUpdate'])
                    : resolvedSettings?.appUpdate,
              };
              setCloudSynced(true);
            }
          } catch {
            // Fall back to server overview settings
          }
        }
        if (resolvedSettings) {
          const savedUrl = (resolvedSettings.appUpdate?.apkDownloadUrl || '').trim();
          setSettings({
            ...resolvedSettings,
            appUpdate: {
              latestVersion: resolvedSettings.appUpdate?.latestVersion || APP_VERSION,
              latestVersionCode: resolvedSettings.appUpdate?.latestVersionCode || APP_VERSION_CODE,
              apkDownloadUrl: savedUrl || DEFAULT_APK_DOWNLOAD_URL,
              releaseNotes: resolvedSettings.appUpdate?.releaseNotes || '',
              forceUpdate: Boolean(resolvedSettings.appUpdate?.forceUpdate),
            },
          });
        } else {
          setSettings(null);
        }

        // Firestore announcements take priority so hidden/deleted notices never reappear from ephemeral disk
        const cloudAnns = await loadFirestoreAnnouncements();
        if (cloudAnns !== null) {
          setAnnouncements(cloudAnns);
        } else {
          setAnnouncements(data.announcements || []);
        }
        if (isGoogleAdmin) {
          void loadRooms();
        }
      } catch {
        pushToast('Could not load admin data. Check your connection and try again.', 'error');
      }
    },
    [isGoogleAdmin, loadFirestoreAnnouncements, loadRooms, pushToast],
  );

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

  const resetQuestionForm = () => {
    setEditingQId(null);
    setQExam('AFCAT');
    setQSubject('Maths');
    setQChapter('');
    setQYearTag('AFCAT-2025-S1');
    setQStatement(false);
    setQText('');
    setQTextHi('');
    setQOpts(['', '', '', '']);
    setQCorrect(0);
    setQExp('');
  };

  const startEditQuestion = (q: Question) => {
    setEditingQId(q.id);
    setQExam(q.exam);
    setQSubject(q.subject);
    setQChapter(q.chapter);
    setQYearTag(q.yearTag);
    setQStatement(Boolean(q.isStatementBased));
    setQText(q.qText);
    setQTextHi(q.qTextHi || '');
    setQOpts([
      q.options[0] || '',
      q.options[1] || '',
      q.options[2] || '',
      q.options[3] || '',
    ]);
    setQCorrect(q.correctIndex);
    setQExp(q.explanation || '');
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || qBusy) return;
    setQBusy(true);
    try {
      const payload = {
        exam: qExam,
        subject: qSubject.trim(),
        chapter: qChapter.trim(),
        yearTag: qYearTag.trim(),
        isStatementBased: qStatement,
        qText: qText.trim(),
        qTextHi: qTextHi.trim() || undefined,
        options: qOpts.map((o) => o.trim()),
        correctIndex: qCorrect,
        explanation: qExp.trim(),
      };
      const endpoint = editingQId
        ? `/api/admin/questions/${encodeURIComponent(editingQId)}`
        : '/api/admin/questions';
      const res = await fetch(apiUrl(endpoint), {
        method: editingQId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data?.error || 'Could not save question.', 'error');
        return;
      }
      if (editingQId) {
        setQuestions((prev) => prev.map((item) => (item.id === editingQId ? data : item)));
        pushToast('Question updated.', 'success');
      } else {
        setQuestions((prev) => [data, ...prev]);
        pushToast('Question added to Aimbook bank.', 'success');
      }
      resetQuestionForm();
      await refreshCatalog();
    } catch {
      pushToast('Network error while saving question.', 'error');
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
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        pushToast(err?.error || 'Could not remove question.', 'error');
        return;
      }
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      setTSelectedQIds((prev) => prev.filter((qid) => qid !== id));
      if (editingQId === id) resetQuestionForm();
      await refreshCatalog();
      pushToast('Question removed.', 'info');
    } catch {
      pushToast('Network error while removing question.', 'error');
    }
  };

  const handlePublishTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || tBusy) return;
    if (tSelectedQIds.length === 0) {
      pushToast('Select at least 1 question before publishing the test.', 'warning');
      return;
    }
    setTBusy(true);
    try {
      const res = await fetch(apiUrl('/api/admin/tests'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: tTitle.trim(),
          exam: tExam,
          subject: tSubject.trim() || 'Mixed Subjects',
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
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        pushToast(err?.error || 'Could not remove test.', 'error');
        return;
      }
      setTests((prev) => prev.filter((t) => t.id !== id));
      await refreshCatalog();
      pushToast('Test removed.', 'info');
    } catch {
      pushToast('Network error while removing test.', 'error');
    }
  };

  const syncAnnouncementToFirestore = async (item: AdminAnnouncement): Promise<boolean> => {
    if (!isGoogleAdmin) return false;
    try {
      const safeId = toSafeFirestoreId(item.id, 'ann');
      await setDoc(doc(db, 'announcements', safeId), {
        title: item.title.trim().slice(0, 120),
        message: item.message.trim().slice(0, 400),
        exam: item.exam === 'AFCAT' || item.exam === 'CDS' ? item.exam : 'BOTH',
        active: Boolean(item.active),
        createdAt: (item.createdAt || new Date().toISOString()).slice(0, 40),
        updatedAt: new Date().toISOString().slice(0, 40),
      });
      setCloudSynced(true);
      return true;
    } catch (err) {
      console.error('Firestore announcement sync error:', err);
      pushToast('Could not save announcement to cloud storage.', 'error');
      return false;
    }
  };

  const resetAnnForm = () => {
    setEditingAnnId(null);
    setATitle('');
    setAMsg('');
    setAExam('BOTH');
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || aBusy) return;
    const cleanTitle = aTitle.trim().slice(0, 120);
    const cleanMsg = aMsg.trim().slice(0, 400);
    if (!cleanTitle || !cleanMsg) {
      pushToast('Enter both a headline and a message.', 'warning');
      return;
    }
    setABusy(true);
    try {
      if (editingAnnId) {
        const existing = announcements.find((a) => a.id === editingAnnId);
        const updatedItem: AdminAnnouncement = {
          id: editingAnnId,
          title: cleanTitle,
          message: cleanMsg,
          exam: aExam,
          active: existing ? existing.active : true,
          createdAt: existing?.createdAt || new Date().toISOString(),
        };
        const cloudOk = await syncAnnouncementToFirestore(updatedItem);
        const res = await fetch(
          apiUrl(`/api/admin/announcements/${encodeURIComponent(editingAnnId)}`),
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ title: cleanTitle, message: cleanMsg, exam: aExam }),
          },
        );
        if (!res.ok && !cloudOk) {
          const err = await res.json().catch(() => ({}));
          pushToast(err?.error || 'Could not update announcement.', 'error');
          return;
        }
        setAnnouncements((prev) =>
          prev.map((a) => (a.id === editingAnnId ? updatedItem : a)),
        );
        resetAnnForm();
        await refreshCatalog();
        pushToast(
          cloudOk ? 'Announcement updated and saved permanently.' : 'Announcement updated.',
          'success',
        );
      } else {
        const newId = `ann-${Date.now()}`;
        let createdItem: AdminAnnouncement = {
          id: newId,
          title: cleanTitle,
          message: cleanMsg,
          exam: aExam,
          active: true,
          createdAt: new Date().toISOString(),
        };
        const res = await fetch(apiUrl('/api/admin/announcements'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ title: cleanTitle, message: cleanMsg, exam: aExam, active: true }),
        });
        if (res.ok) {
          const serverData = (await res.json()) as AdminAnnouncement;
          createdItem = { ...serverData, id: toSafeFirestoreId(serverData.id, 'ann') };
        }
        const cloudOk = await syncAnnouncementToFirestore(createdItem);
        if (!res.ok && !cloudOk) {
          pushToast('Could not publish announcement.', 'error');
          return;
        }
        setAnnouncements((prev) => [createdItem, ...prev.filter((a) => a.id !== createdItem.id)]);
        resetAnnForm();
        await refreshCatalog();
        pushToast(
          cloudOk ? 'Announcement published and saved permanently.' : 'Announcement published.',
          'success',
        );
      }
    } catch {
      pushToast('Network error while saving announcement.', 'error');
    } finally {
      setABusy(false);
    }
  };

  const handleToggleAnnouncement = async (item: AdminAnnouncement) => {
    if (!token) return;
    const nextItem: AdminAnnouncement = { ...item, active: !item.active };
    try {
      const cloudOk = await syncAnnouncementToFirestore(nextItem);
      const res = await fetch(
        apiUrl(`/api/admin/announcements/${encodeURIComponent(item.id)}`),
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ active: nextItem.active }),
        },
      );
      if (!res.ok && !cloudOk) {
        pushToast('Could not update announcement visibility.', 'error');
        return;
      }
      setAnnouncements((prev) => prev.map((a) => (a.id === item.id ? nextItem : a)));
      await refreshCatalog();
      pushToast(
        nextItem.active
          ? 'Announcement is now visible on Home.'
          : cloudOk
            ? 'Announcement hidden permanently.'
            : 'Announcement hidden.',
        'info',
      );
    } catch {
      pushToast('Network error while updating announcement.', 'error');
    }
  };

  const handleDeleteAnnouncement = async (item: AdminAnnouncement) => {
    if (!token) return;
    try {
      let cloudOk = false;
      if (isGoogleAdmin) {
        try {
          await deleteDoc(doc(db, 'announcements', toSafeFirestoreId(item.id, 'ann')));
          cloudOk = true;
          setCloudSynced(true);
        } catch (err) {
          console.error('Firestore announcement delete error:', err);
        }
      }
      const res = await fetch(
        apiUrl(`/api/admin/announcements/${encodeURIComponent(item.id)}`),
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok && !cloudOk) {
        pushToast('Could not delete announcement.', 'error');
        return;
      }
      setAnnouncements((prev) => prev.filter((a) => a.id !== item.id));
      if (editingAnnId === item.id) resetAnnForm();
      await refreshCatalog();
      pushToast('Announcement deleted permanently.', 'info');
    } catch {
      pushToast('Network error while deleting announcement.', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !settings || sBusy) return;
    setSBusy(true);
    const cleanSettings: PlatformSettings = {
      appName: (settings.appName || 'Aimbook').trim().slice(0, 40) || 'Aimbook',
      allowAiGeneration: Boolean(settings.allowAiGeneration),
      dailyAiLimitPerRoom: Math.max(1, Math.min(25, Number(settings.dailyAiLimitPerRoom) || 5)),
      defaultExamMode: settings.defaultExamMode === 'CDS' ? 'CDS' : 'AFCAT',
      maintenanceBanner: (settings.maintenanceBanner || '').trim().slice(0, 240),
      appUpdate: settings.appUpdate
        ? {
            latestVersion: (settings.appUpdate.latestVersion || APP_VERSION).trim(),
            latestVersionCode: Math.max(
              1,
              Math.min(99999, Number(settings.appUpdate.latestVersionCode) || APP_VERSION_CODE),
            ),
            apkDownloadUrl: (settings.appUpdate.apkDownloadUrl || '').trim(),
            releaseNotes: (settings.appUpdate.releaseNotes || '').trim().slice(0, 300),
            forceUpdate: Boolean(settings.appUpdate.forceUpdate),
          }
        : undefined,
    };

    try {
      let cloudOk = false;
      if (isGoogleAdmin) {
        try {
          await setDoc(doc(db, 'platformConfig', 'global'), {
            ...cleanSettings,
            appUpdate: cleanSettings.appUpdate || null,
            updatedAt: new Date().toISOString().slice(0, 40),
          });
          cloudOk = true;
          setCloudSynced(true);
        } catch (err) {
          console.error('Firestore platformConfig save error:', err);
          pushToast('Could not sync settings to cloud storage.', 'error');
        }
      }
      const res = await fetch(apiUrl('/api/admin/settings'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(cleanSettings),
      });
      if (!res.ok && !cloudOk) {
        pushToast('Failed to update settings.', 'error');
        return;
      }
      setSettings(cleanSettings);
      await refreshCatalog();
      pushToast(
        cloudOk ? 'Platform settings saved permanently.' : 'Platform settings saved.',
        'success',
      );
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
      setImpStatus(
        `Imported ${data.importedCount} official PYQ questions and published "${data.paper?.title}".`,
      );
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

  const filteredQuestions = useMemo(() => {
    const term = qSearch.trim().toLowerCase();
    return questions.filter((q) => {
      if (qFilterExam !== 'ALL' && q.exam !== qFilterExam) return false;
      if (!term) return true;
      return (
        q.qText.toLowerCase().includes(term) ||
        q.subject.toLowerCase().includes(term) ||
        q.chapter.toLowerCase().includes(term) ||
        q.yearTag.toLowerCase().includes(term)
      );
    });
  }, [qFilterExam, qSearch, questions]);

  const testPickerQuestions = useMemo(() => {
    const term = tPickerSearch.trim().toLowerCase();
    return questions.filter((q) => {
      if (q.exam !== tExam) return false;
      if (!term) return true;
      return (
        q.qText.toLowerCase().includes(term) ||
        q.subject.toLowerCase().includes(term) ||
        q.chapter.toLowerCase().includes(term)
      );
    });
  }, [questions, tExam, tPickerSearch]);

  const filteredAnnouncements = useMemo(() => {
    if (annFilter === 'VISIBLE') return announcements.filter((a) => a.active);
    if (annFilter === 'HIDDEN') return announcements.filter((a) => !a.active);
    return announcements;
  }, [annFilter, announcements]);

  const afcatCount = questions.filter((q) => q.exam === 'AFCAT').length;
  const cdsCount = questions.filter((q) => q.exam === 'CDS').length;
  const visibleAnnCount = announcements.filter((a) => a.active).length;
  const hiddenAnnCount = announcements.length - visibleAnnCount;
  const testPreviewDuration = calculateAutoDurationSeconds(
    tExam,
    Math.max(1, tSelectedQIds.length),
    tSubject,
  );
  const testPreviewMarking = getMarkingForTest(tExam, tSubject);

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
    <div className="space-y-6">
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

      {/* Stats Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Question Bank</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {questions.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
            {afcatCount} AFCAT · {cdsCount} CDS
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Published Tests</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {tests.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Global catalog</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Announcements</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {visibleAnnCount} visible
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
            {hiddenAnnCount} hidden
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Cloud Sync</p>
          <p className="mt-1 text-sm font-semibold flex items-center gap-1.5 text-slate-900">
            <Cloud
              className={`w-4 h-4 ${isGoogleAdmin && cloudSynced ? 'text-emerald-600' : 'text-amber-600'}`}
              aria-hidden="true"
            />
            {isGoogleAdmin ? (cloudSynced ? 'Permanent' : 'Ready') : 'Sign in as Admin'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {isGoogleAdmin ? `${roomsList.length} Squad rooms loaded` : 'For permanent hide/delete'}
          </p>
        </div>
      </section>

      <nav className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg w-fit">
        {(
          [
            ['questions', 'Question Bank', FileText],
            ['import', 'Import PYQs', Upload],
            ['tests', 'Tests & Mocks', Plus],
            ['announcements', 'Announcements', Megaphone],
            ['rooms', 'Squad Rooms', Users],
            ['settings', 'Settings', SettingsIcon],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setSection(id);
              if (id === 'rooms' && isGoogleAdmin && roomsList.length === 0) {
                void loadRooms();
              }
            }}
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
                  onChange={(e) => {
                    const next = e.target.value as ExamMode;
                    setImpExam(next);
                    setImpYearTag(next === 'AFCAT' ? 'AFCAT-2025-S1' : 'CDS-2025-1');
                  }}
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
          <form onSubmit={handleSaveQuestion} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                {editingQId ? 'Edit Question' : 'Add Question to Bank'}
              </h2>
              {editingQId && (
                <button
                  type="button"
                  onClick={resetQuestionForm}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Cancel
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="aq-exam" className="block text-xs font-medium text-slate-700 mb-1">Exam</label>
                <select
                  id="aq-exam"
                  value={qExam}
                  onChange={(e) => {
                    const next = e.target.value as 'AFCAT' | 'CDS';
                    setQExam(next);
                    if (!editingQId) {
                      setQYearTag(next === 'AFCAT' ? 'AFCAT-2025-S1' : 'CDS-2025-1');
                    }
                  }}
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
              {qBusy
                ? 'Saving...'
                : editingQId
                  ? 'Save Question Changes'
                  : 'Save Question to Bank'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            <div className="px-5 py-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Stored Questions ({filteredQuestions.length})
                </h2>
                <div className="flex items-center gap-1.5">
                  {(['ALL', 'AFCAT', 'CDS'] as const).map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => setQFilterExam(ex)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                        qFilterExam === ex
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={qSearch}
                  onChange={(e) => setQSearch(e.target.value)}
                  placeholder="Search by keyword, subject, chapter, or year tag..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="max-h-[620px] overflow-y-auto divide-y divide-slate-100">
              {filteredQuestions.length === 0 ? (
                <p className="px-5 py-8 text-xs text-slate-500 text-center">No matching questions found.</p>
              ) : (
                filteredQuestions.map((q) => (
                  <div key={q.id} className="px-5 py-4 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {q.exam} · {q.subject} · {q.chapter} · {q.yearTag}
                        {q.isStatementBased ? ' · Statement' : ''}
                      </p>
                      <p className="mt-1 text-sm text-slate-900 line-clamp-2">{q.qText}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit question ${q.id}`}
                        onClick={() => startEditQuestion(q)}
                        className="p-2 text-slate-400 hover:text-[#1D4ED8] rounded-lg cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete question ${q.id}`}
                        onClick={() => void handleDeleteQuestion(q.id)}
                        className="p-2 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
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
                  onChange={(e) => {
                    setTExam(e.target.value as ExamMode);
                    setTSelectedQIds([]);
                  }}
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
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-700">
                  Select {tExam} questions ({tSelectedQIds.length} selected)
                </p>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      const ids = testPickerQuestions.map((q) => q.id);
                      setTSelectedQIds((prev) => Array.from(new Set([...prev, ...ids])).slice(0, 150));
                    }}
                    className="text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Select filtered
                  </button>
                  {tSelectedQIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTSelectedQIds([])}
                      className="text-slate-500 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={tPickerSearch}
                onChange={(e) => setTPickerSearch(e.target.value)}
                placeholder={`Filter ${tExam} questions...`}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {testPickerQuestions.length === 0 ? (
                  <p className="px-3 py-4 text-xs text-slate-500 text-center">No {tExam} questions match.</p>
                ) : (
                  testPickerQuestions.map((q) => {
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
                          {q.subject} · {q.chapter}: {q.qText}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
              {tSelectedQIds.length > 0 && (
                <p className="text-[11px] text-slate-500 font-mono">
                  Auto timer: {formatTimer(testPreviewDuration)} · Marking: +{testPreviewMarking.correct} / {testPreviewMarking.wrong}
                </p>
              )}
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
            {tests.length === 0 ? (
              <p className="px-5 py-8 text-xs text-slate-500 text-center">No tests published yet.</p>
            ) : (
              tests.map((t) => (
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
              ))
            )}
          </div>
        </div>
      )}

      {section === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleSaveAnnouncement} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                {editingAnnId ? 'Edit Notice' : 'Broadcast Notice'}
              </h2>
              {editingAnnId && (
                <button
                  type="button"
                  onClick={resetAnnForm}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Cancel
                </button>
              )}
            </div>
            {!isGoogleAdmin && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Sign in to Aimbook with your Google admin email so hide/delete changes save permanently across server restarts.
              </p>
            )}
            <div>
              <label htmlFor="ann-title" className="block text-xs font-medium text-slate-700 mb-1">Headline</label>
              <input
                id="ann-title"
                type="text"
                maxLength={120}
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
                maxLength={400}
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
              {aBusy
                ? 'Saving...'
                : editingAnnId
                  ? 'Save Changes'
                  : 'Post Announcement'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Notices ({filteredAnnouncements.length})
              </h2>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['ALL', 'All'],
                    ['VISIBLE', `Visible (${visibleAnnCount})`],
                    ['HIDDEN', `Hidden (${hiddenAnnCount})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAnnFilter(id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                      annFilter === id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {filteredAnnouncements.length === 0 ? (
              <p className="px-5 py-8 text-xs text-slate-500 text-center">
                No announcements here. Hidden notices stay hidden until you click Show.
              </p>
            ) : (
              filteredAnnouncements.map((a) => (
                <div key={a.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{a.title}</p>
                    <p className="text-xs text-slate-600 mt-1">{a.message}</p>
                    <p className="text-xs text-slate-400 mt-1">
                      {a.exam} · {a.active ? 'Visible on Home' : 'Hidden'} · {formatDateLabel(a.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleAnnouncement(a)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg cursor-pointer ${
                        a.active
                          ? 'border-slate-300 text-slate-700 hover:bg-slate-50'
                          : 'border-blue-200 bg-blue-50 text-[#1D4ED8] hover:bg-blue-100'
                      }`}
                    >
                      {a.active ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                          Hide
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          Show
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit announcement ${a.title}`}
                      onClick={() => {
                        setEditingAnnId(a.id);
                        setATitle(a.title);
                        setAMsg(a.message);
                        setAExam(a.exam);
                      }}
                      className="p-1.5 text-slate-400 hover:text-[#1D4ED8] rounded-lg cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete announcement ${a.title}`}
                      onClick={() => void handleDeleteAnnouncement(a)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'rooms' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Squad Rooms ({roomsList.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Read-only overview of active study rooms stored in Firestore.
              </p>
            </div>
            {isGoogleAdmin && (
              <button
                type="button"
                onClick={() => void loadRooms()}
                disabled={roomsLoading}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
              >
                {roomsLoading ? 'Refreshing...' : 'Refresh'}
              </button>
            )}
          </div>
          {!isGoogleAdmin ? (
            <p className="px-5 py-8 text-xs text-slate-500 text-center">
              Sign in with your Google admin email ({ADMIN_EMAIL}) to view Squad rooms.
            </p>
          ) : roomsLoading ? (
            <p className="px-5 py-8 text-xs text-slate-500 text-center">Loading Squad rooms...</p>
          ) : roomsList.length === 0 ? (
            <p className="px-5 py-8 text-xs text-slate-500 text-center">No Squad rooms found yet.</p>
          ) : (
            roomsList.map((rm) => (
              <div key={rm.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{rm.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Code: <span className="font-mono text-slate-800">{rm.inviteCode}</span> ·{' '}
                    {rm.memberCount} member{rm.memberCount === 1 ? '' : 's'} ({rm.memberNames.join(', ')})
                  </p>
                </div>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {rm.sharedStreak}d streak · Active {formatDateLabel(rm.lastActivityAt)}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'settings' && settings && (
        <form onSubmit={handleSaveSettings} className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h2 className="text-base font-semibold text-slate-900">Global App Configuration</h2>
          {!isGoogleAdmin && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Sign in to Aimbook with your Google admin email so settings persist across restarts.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ps-app-name" className="block text-xs font-medium text-slate-700 mb-1">
                App Name
              </label>
              <input
                id="ps-app-name"
                type="text"
                maxLength={40}
                value={settings.appName}
                onChange={(e) => setSettings({ ...settings, appName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ps-default-exam" className="block text-xs font-medium text-slate-700 mb-1">
                Default Exam Mode
              </label>
              <select
                id="ps-default-exam"
                value={settings.defaultExamMode}
                onChange={(e) =>
                  setSettings({ ...settings, defaultExamMode: e.target.value as ExamMode })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="AFCAT">AFCAT</option>
                <option value="CDS">CDS</option>
              </select>
            </div>
          </div>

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
              maxLength={240}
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
                Current app build is v{APP_VERSION} (Build {APP_VERSION_CODE}). When you release a newer APK, set the version and link below.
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
                  value={settings.appUpdate?.latestVersion || APP_VERSION}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      appUpdate: {
                        latestVersion: e.target.value,
                        latestVersionCode: settings.appUpdate?.latestVersionCode || APP_VERSION_CODE,
                        apkDownloadUrl: settings.appUpdate?.apkDownloadUrl || '',
                        releaseNotes: settings.appUpdate?.releaseNotes || '',
                        forceUpdate: Boolean(settings.appUpdate?.forceUpdate),
                      },
                    })
                  }
                  placeholder={APP_VERSION}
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
                  value={settings.appUpdate?.latestVersionCode || APP_VERSION_CODE}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      appUpdate: {
                        latestVersion: settings.appUpdate?.latestVersion || APP_VERSION,
                        latestVersionCode: Number(e.target.value) || APP_VERSION_CODE,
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
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="upd-url" className="block text-xs font-medium text-slate-700">
                  Direct APK Download URL (HTTPS)
                </label>
                {(settings.appUpdate?.apkDownloadUrl || '') !== DEFAULT_APK_DOWNLOAD_URL && (
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        appUpdate: {
                          latestVersion: settings.appUpdate?.latestVersion || APP_VERSION,
                          latestVersionCode: settings.appUpdate?.latestVersionCode || APP_VERSION_CODE,
                          apkDownloadUrl: DEFAULT_APK_DOWNLOAD_URL,
                          releaseNotes: settings.appUpdate?.releaseNotes || '',
                          forceUpdate: Boolean(settings.appUpdate?.forceUpdate),
                        },
                      })
                    }
                    className="text-[11px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Use default link
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="upd-url"
                  type="url"
                  value={settings.appUpdate?.apkDownloadUrl ?? ''}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      appUpdate: {
                        latestVersion: settings.appUpdate?.latestVersion || APP_VERSION,
                        latestVersionCode: settings.appUpdate?.latestVersionCode || APP_VERSION_CODE,
                        apkDownloadUrl: e.target.value,
                        releaseNotes: settings.appUpdate?.releaseNotes || '',
                        forceUpdate: Boolean(settings.appUpdate?.forceUpdate),
                      },
                    })
                  }
                  placeholder={DEFAULT_APK_DOWNLOAD_URL}
                  className="w-full pl-3 pr-9 py-2 text-sm border border-slate-300 rounded-lg"
                />
                {settings.appUpdate?.apkDownloadUrl && (
                  <button
                    type="button"
                    aria-label="Clear APK download link"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        appUpdate: {
                          latestVersion: settings.appUpdate?.latestVersion || APP_VERSION,
                          latestVersionCode: settings.appUpdate?.latestVersionCode || APP_VERSION_CODE,
                          apkDownloadUrl: '',
                          releaseNotes: settings.appUpdate?.releaseNotes || '',
                          forceUpdate: Boolean(settings.appUpdate?.forceUpdate),
                        },
                      })
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Pre-filled with your GitHub Releases link every time you open Settings. Edit or clear it anytime.
              </p>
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
                      latestVersion: settings.appUpdate?.latestVersion || APP_VERSION,
                      latestVersionCode: settings.appUpdate?.latestVersionCode || APP_VERSION_CODE,
                      apkDownloadUrl: settings.appUpdate?.apkDownloadUrl || '',
                      releaseNotes: e.target.value,
                      forceUpdate: Boolean(settings.appUpdate?.forceUpdate),
                    },
                  })
                }
                placeholder="Added video tasks, permanent announcement controls, and unified Daily Tests."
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
                      latestVersion: settings.appUpdate?.latestVersion || APP_VERSION,
                      latestVersionCode: settings.appUpdate?.latestVersionCode || APP_VERSION_CODE,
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
