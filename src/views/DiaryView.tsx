import React, { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Paperclip, X } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { logAudit, removeDocument, upsertDocument } from '../lib/dataService';
import { getTodayIso, sanitizeId } from '../lib/constants';
import type {
  ClassRecord,
  DiaryEntry,
  ErpUser,
  StaffRecord,
  SubjectRecord,
} from '../types';

interface DiaryViewProps {
  currentUser: ErpUser;
  staffProfile?: StaffRecord;
  classes: ClassRecord[];
  subjects: SubjectRecord[];
  diaryEntries: DiaryEntry[];
  allowedClassIds?: string[];
  readOnly?: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const DiaryView: React.FC<DiaryViewProps> = ({
  currentUser,
  staffProfile,
  classes,
  subjects,
  diaryEntries,
  allowedClassIds,
  readOnly = false,
  onRefresh,
  onNotify,
}) => {
  const [filterClass, setFilterClass] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DiaryEntry | null>(null);
  const [saving, setSaving] = useState(false);

  const visibleClasses = useMemo(
    () =>
      allowedClassIds && allowedClassIds.length > 0
        ? classes.filter((c) => allowedClassIds.includes(c.id))
        : classes,
    [classes, allowedClassIds]
  );

  const filtered = useMemo(() => {
    return diaryEntries.filter((d) => {
      if (allowedClassIds && allowedClassIds.length > 0 && !allowedClassIds.includes(d.classId)) {
        return false;
      }
      if (filterClass && d.classId !== filterClass) return false;
      if (filterDate && d.date !== filterDate) return false;
      return true;
    });
  }, [diaryEntries, allowedClassIds, filterClass, filterDate]);

  const [form, setForm] = useState({
    id: '',
    date: getTodayIso(),
    classId: visibleClasses[0]?.id || '',
    section: 'A',
    subject: subjects[0]?.name || '',
    title: '',
    homeworkDetails: '',
    classworkDetails: '',
    instructions: '',
    testAnnouncement: '',
    submissionDate: '',
    teacherRemarks: '',
    attachmentName: '',
    attachmentData: '',
  });

  const handleAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 350_000) {
      onNotify('error', 'Attachment must be smaller than 350 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({
        ...prev,
        attachmentName: file.name.slice(0, 160),
        attachmentData: String(reader.result || ''),
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.classId || !form.subject.trim() || !form.title.trim()) {
      onNotify('error', 'Class, Subject, and Title are required.');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const existing = diaryEntries.find((x) => x.id === form.id);
      const clsName = classes.find((c) => c.id === form.classId)?.name || '';
      const record: DiaryEntry = {
        id: form.id || sanitizeId(`diary_${form.date}_${Date.now()}`),
        date: form.date,
        classId: form.classId,
        className: clsName,
        section: form.section.trim(),
        subject: form.subject.trim(),
        teacherId: staffProfile?.id || currentUser.linkedEntityId || '',
        teacherName: staffProfile?.employeeName || currentUser.displayName,
        title: form.title.trim(),
        homeworkDetails: form.homeworkDetails.trim(),
        classworkDetails: form.classworkDetails.trim(),
        instructions: form.instructions.trim(),
        testAnnouncement: form.testAnnouncement.trim(),
        submissionDate: form.submissionDate,
        teacherRemarks: form.teacherRemarks.trim(),
        attachmentName: form.attachmentName,
        attachmentData: form.attachmentData,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await upsertDocument('diary_entries', record);
      await logAudit({
        action: form.id ? 'Updated Diary Entry' : 'Published Diary Entry',
        module: 'Student Diary',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${record.className} ${record.section} · ${record.subject} · ${record.title}`,
      });
      await onRefresh();
      setFormOpen(false);
      onNotify('success', 'Diary entry published.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save diary entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
          >
            <option value="">All Classes</option>
            {visibleClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
          />
          {filterDate && (
            <button
              type="button"
              onClick={() => setFilterDate('')}
              className="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
            >
              Clear Date
            </button>
          )}
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={() => {
              setForm({
                id: '',
                date: getTodayIso(),
                classId: visibleClasses[0]?.id || '',
                section: visibleClasses[0]?.sections?.[0] || 'A',
                subject: subjects[0]?.name || '',
                title: '',
                homeworkDetails: '',
                classworkDetails: '',
                instructions: '',
                testAnnouncement: '',
                submissionDate: '',
                teacherRemarks: '',
                attachmentName: '',
                attachmentData: '',
              });
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer w-fit"
          >
            <Plus className="w-4 h-4" />
            Post Homework / Diary
          </button>
        )}
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No diary entries found for the selected filter.
          </div>
        ) : (
          filtered.map((entry) => (
            <div key={entry.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-emerald-700">
                    {entry.className || 'Class'} {entry.section ? `- ${entry.section}` : ''} ·{' '}
                    {entry.subject} · {entry.date}
                  </p>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5">{entry.title}</h3>
                  <p className="text-xs text-slate-500">Posted by {entry.teacherName || 'Teacher'}</p>
                </div>
                {!readOnly && (
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setForm({
                          id: entry.id,
                          date: entry.date,
                          classId: entry.classId,
                          section: entry.section || '',
                          subject: entry.subject,
                          title: entry.title,
                          homeworkDetails: entry.homeworkDetails || '',
                          classworkDetails: entry.classworkDetails || '',
                          instructions: entry.instructions || '',
                          testAnnouncement: entry.testAnnouncement || '',
                          submissionDate: entry.submissionDate || '',
                          teacherRemarks: entry.teacherRemarks || '',
                          attachmentName: entry.attachmentName || '',
                          attachmentData: entry.attachmentData || '',
                        });
                        setFormOpen(true);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-sky-700 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(entry)}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-slate-700">
                {entry.homeworkDetails && (
                  <div className="bg-slate-50 rounded-lg p-3">
                    <p className="text-xs font-semibold text-slate-500 mb-1">Homework</p>
                    <p className="whitespace-pre-wrap">{entry.homeworkDetails}</p>
                  </div>
                )}
                {entry.classworkDetails && (
                  <div className="bg-slate-50 rounded-lg p-3">
                    <p className="text-xs font-semibold text-slate-500 mb-1">Classwork</p>
                    <p className="whitespace-pre-wrap">{entry.classworkDetails}</p>
                  </div>
                )}
              </div>

              {(entry.instructions || entry.testAnnouncement || entry.submissionDate) && (
                <div className="text-xs text-slate-600 space-y-1 pt-1">
                  {entry.testAnnouncement && (
                    <p>
                      <strong className="text-amber-700">Test Notice:</strong> {entry.testAnnouncement}
                    </p>
                  )}
                  {entry.instructions && (
                    <p>
                      <strong>Instructions:</strong> {entry.instructions}
                    </p>
                  )}
                  {entry.submissionDate && (
                    <p>
                      <strong>Due Date:</strong> {entry.submissionDate}
                    </p>
                  )}
                </div>
              )}

              {entry.attachmentName && entry.attachmentData && (
                <a
                  href={entry.attachmentData}
                  download={entry.attachmentName}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline pt-1"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  Download: {entry.attachmentName}
                </a>
              )}
            </div>
          ))
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {form.id ? 'Edit Diary Entry' : 'Publish Homework / Diary'}
              </h3>
              <button type="button" onClick={() => setFormOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
                <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
                <select required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                  {visibleClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
                <input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject *</label>
                <input required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} list="subj-list" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                <datalist id="subj-list">
                  {subjects.map((s) => <option key={s.id} value={s.name} />)}
                </datalist>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Title *</label>
                <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Chapter 3 Exercise Questions" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Homework Details</label>
                <textarea rows={3} value={form.homeworkDetails} onChange={(e) => setForm({ ...form, homeworkDetails: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Classwork Details</label>
                <textarea rows={2} value={form.classworkDetails} onChange={(e) => setForm({ ...form, classworkDetails: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Test Announcement</label>
                <input value={form.testAnnouncement} onChange={(e) => setForm({ ...form, testAnnouncement: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Submission Date</label>
                <input type="date" value={form.submissionDate} onChange={(e) => setForm({ ...form, submissionDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Instructions</label>
                <input value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Optional Attachment (max 350 KB)</label>
                <input type="file" onChange={handleAttachment} className="text-xs" />
                {form.attachmentName && <p className="text-xs text-emerald-700 mt-1">Attached: {form.attachmentName}</p>}
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer">
                  {saving ? 'Saving...' : 'Publish Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Diary Entry"
        description={`Delete "${deleteTarget?.title}"?`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleteTarget) return;
          await removeDocument('diary_entries', deleteTarget.id);
          await onRefresh();
          setDeleteTarget(null);
          onNotify('success', 'Diary entry deleted.');
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
