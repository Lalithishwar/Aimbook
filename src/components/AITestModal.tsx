import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Loader2, Play, Sparkles, X } from 'lucide-react';
import type { ExamMode, TestPaper } from '../types';
import { apiUrl } from '../utils/apiBase';
import { EXAM_CONFIGS } from '../utils/examEngine';

type GenMode = 'TOPIC' | 'SUBJECT' | 'CHAPTER' | 'PYQ' | 'NOTES';

export interface AITestPrefill {
  exam?: ExamMode;
  subject?: string;
  topic?: string;
  mode?: GenMode;
}

interface AITestModalProps {
  open: boolean;
  defaultExam: ExamMode;
  prefill?: AITestPrefill | null;
  onClose: () => void;
  onGenerated: (paper: TestPaper, startImmediately: boolean, addAsTask?: boolean) => Promise<void>;
}

const MODE_OPTIONS: Array<{ id: GenMode; label: string }> = [
  { id: 'TOPIC', label: 'Topic (PYQs)' },
  { id: 'SUBJECT', label: 'Subject (PYQs)' },
  { id: 'CHAPTER', label: 'Chapter (PYQs)' },
  { id: 'PYQ', label: 'Past Paper Mix' },
  { id: 'NOTES', label: 'From Notes' },
];

const QUESTION_COUNTS = [5, 10, 15, 20, 25, 30];

export function AITestModal({ open, defaultExam, prefill, onClose, onGenerated }: AITestModalProps) {
  const [exam, setExam] = useState<ExamMode>(defaultExam);
  const [mode, setMode] = useState<GenMode>('TOPIC');
  const [subject, setSubject] = useState<string>(EXAM_CONFIGS[defaultExam].subjects[0]);
  const [chapterOrTopic, setChapterOrTopic] = useState('');
  const [pyqYears, setPyqYears] = useState('2018–2026');
  const [notes, setNotes] = useState('');
  const [count, setCount] = useState(10);
  const [statementBased, setStatementBased] = useState(defaultExam === 'CDS');
  const [startNow, setStartNow] = useState(false);
  const [addAsTask, setAddAsTask] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const nextExam = prefill?.exam || defaultExam;
    setExam(nextExam);
    const validSubjects = EXAM_CONFIGS[nextExam].subjects;
    const nextSubj = prefill?.subject && validSubjects.includes(prefill.subject)
      ? prefill.subject
      : validSubjects[0];
    setSubject(nextSubj);
    setMode(prefill?.mode || (prefill?.topic ? 'TOPIC' : 'PYQ'));
    setChapterOrTopic(prefill?.topic || '');
    setStatementBased(nextExam === 'CDS');
    setAddAsTask(true);
    setError(null);
  }, [open, prefill, defaultExam]);

  if (!open) return null;

  const chapters = EXAM_CONFIGS[exam].chaptersBySubject[subject] || [];

  const handleExamChange = (next: ExamMode) => {
    setExam(next);
    const nextSubject = EXAM_CONFIGS[next].subjects[0];
    setSubject(nextSubject);
    setChapterOrTopic('');
    setStatementBased(next === 'CDS');
  };

  const handleSubjectChange = (nextSubject: string) => {
    setSubject(nextSubject);
    if (mode === 'CHAPTER') {
      const nextChaps = EXAM_CONFIGS[exam].chaptersBySubject[nextSubject] || [];
      setChapterOrTopic(nextChaps[0] || '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || loading) return;
    if (mode === 'NOTES' && notes.trim().length < 6) {
      setError('Paste some study notes to create questions from them.');
      return;
    }
    if ((mode === 'TOPIC' || mode === 'CHAPTER') && chapterOrTopic.trim().length < 2) {
      setError(`Enter or pick a ${mode === 'CHAPTER' ? 'chapter' : 'topic'} first.`);
      return;
    }
    submittingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(apiUrl('/api/ai/generate-test'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exam,
          mode,
          subject,
          chapterOrTopic: chapterOrTopic.trim(),
          pyqYears,
          notes: notes.trim(),
          count,
          statementBased,
          pyqOnly: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not create AI test.');
        return;
      }
      await onGenerated(data as TestPaper, startNow, addAsTask);
      setNotes('');
      setChapterOrTopic('');
      onClose();
    } catch {
      setError(
        Capacitor.isNativePlatform()
          ? 'Could not reach the Aimbook server. Make sure the app is published and your phone is online.'
          : 'Could not reach the server. Please try again.',
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-gen-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-6 animate-fade-in">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h3 id="ai-gen-title" className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
              Create AI Test (PYQ Mode)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Pulls real past-paper PYQ patterns strictly for the topic or subject you pick and adds to Daily Tests.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Create AI Test"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Exam toggle */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Exam</span>
            <div className="grid grid-cols-2 gap-2">
              {(['AFCAT', 'CDS'] as ExamMode[]).map((eMode) => {
                const active = exam === eMode;
                return (
                  <button
                    key={eMode}
                    type="button"
                    onClick={() => handleExamChange(eMode)}
                    className={`py-2 px-3 rounded-lg text-sm font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {eMode === 'AFCAT' ? 'AFCAT (+3 / -1)' : 'CDS (English, GS, Maths)'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode tabs */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Source focus</span>
            <div className="flex flex-wrap gap-1.5">
              {MODE_OPTIONS.map((opt) => {
                const active = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMode(opt.id);
                      if (opt.id === 'CHAPTER' && !chapterOrTopic && chapters.length > 0) {
                        setChapterOrTopic(chapters[0]);
                      }
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ai-subject" className="block text-xs font-medium text-slate-700 mb-1.5">
                Subject
              </label>
              <select
                id="ai-subject"
                value={subject}
                onChange={(e) => handleSubjectChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
              >
                {EXAM_CONFIGS[exam].subjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ai-years" className="block text-xs font-medium text-slate-700 mb-1.5">
                PYQ Year Range
              </label>
              <select
                id="ai-years"
                value={pyqYears}
                onChange={(e) => setPyqYears(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
              >
                <option value="2018–2026">Last 30 Papers (2018–2026)</option>
                <option value="2022–2026">Recent PYQs (2022–2026)</option>
                <option value="2024–2026">Latest PYQs (2024–2026)</option>
              </select>
            </div>
          </div>

          {mode === 'CHAPTER' && (
            <div>
              <label htmlFor="ai-chapter" className="block text-xs font-medium text-slate-700 mb-1.5">
                Chapter
              </label>
              <select
                id="ai-chapter"
                value={chapterOrTopic}
                onChange={(e) => setChapterOrTopic(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
              >
                {chapters.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(mode === 'TOPIC' || mode === 'PYQ') && (
            <div>
              <label htmlFor="ai-topic" className="block text-xs font-medium text-slate-700 mb-1.5">
                {mode === 'TOPIC' ? 'Topic name' : 'Focus topic (optional)'}
              </label>
              <input
                id="ai-topic"
                type="text"
                value={chapterOrTopic}
                onChange={(e) => setChapterOrTopic(e.target.value)}
                placeholder={
                  exam === 'AFCAT'
                    ? 'e.g., Defence & Air Force, Profit & Loss, Idioms'
                    : 'e.g., Polity, Modern History, Trigonometry'
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
              />
            </div>
          )}

          <div>
            <label htmlFor="ai-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              {mode === 'NOTES' ? 'Paste your notes' : 'Extra instructions (optional)'}
            </label>
            <textarea
              id="ai-notes"
              rows={mode === 'NOTES' ? 5 : 2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                mode === 'NOTES'
                  ? 'Paste bullet points, formulas, or short notes here...'
                  : 'e.g., Strictly past-paper PYQ questions only'
              }
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
            />
          </div>

          <div className="space-y-3 pt-1">
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">Number of questions</span>
              <div className="grid grid-cols-6 gap-1.5">
                {QUESTION_COUNTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className={`py-1.5 text-xs font-mono tabular-nums font-medium rounded-lg border cursor-pointer transition-colors ${
                      count === n
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
              {exam === 'CDS' && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={statementBased}
                    onChange={(e) => setStatementBased(e.target.checked)}
                    className="rounded border-slate-300 text-[#1D4ED8]"
                  />
                  Statement questions (CDS style)
                </label>
              )}

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addAsTask}
                  onChange={(e) => setAddAsTask(e.target.checked)}
                  className="rounded border-slate-300 text-[#1D4ED8]"
                />
                Add as Squad task (default 22:30)
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={startNow}
                  onChange={(e) => setStartNow(e.target.checked)}
                  className="rounded border-slate-300 text-[#1D4ED8]"
                />
                Start right after creating
              </label>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : startNow ? (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {loading
                ? count > 15
                  ? `Creating ${count} Qs...`
                  : 'Creating...'
                : startNow
                  ? addAsTask
                    ? 'Create, Add Task & Start'
                    : 'Create & Start'
                  : addAsTask
                    ? 'Create & Add Task'
                    : 'Add to Daily Tests'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
