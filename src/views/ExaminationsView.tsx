import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Save, FileCheck2, X } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { batchUpsertDocuments, logAudit, removeDocument, upsertDocument } from '../lib/dataService';
import { computeGrade, DEFAULT_GRADES, getTodayIso, sanitizeId } from '../lib/constants';
import type {
  ClassRecord,
  ErpUser,
  Examination,
  ExamStatus,
  MarkRecord,
  SchoolSettings,
  StudentRecord,
  SubjectRecord,
} from '../types';

interface ExaminationsViewProps {
  settings: SchoolSettings;
  currentUser: ErpUser;
  classes: ClassRecord[];
  subjects: SubjectRecord[];
  students: StudentRecord[];
  examinations: Examination[];
  marks: MarkRecord[];
  allowedClassIds?: string[];
  allowedSubjects?: string[];
  onRefresh: () => Promise<void>;
  onOpenResultCards: (examId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const ExaminationsView: React.FC<ExaminationsViewProps> = ({
  settings,
  currentUser,
  classes,
  subjects,
  students,
  examinations,
  marks,
  allowedClassIds,
  allowedSubjects,
  onRefresh,
  onOpenResultCards,
  onNotify,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const [selectedExamId, setSelectedExamId] = useState(examinations[0]?.id || '');
  const [classId, setClassId] = useState('');
  const [section, setSection] = useState('');
  const [subject, setSubject] = useState('');

  const [examFormOpen, setExamFormOpen] = useState(false);
  const [examForm, setExamForm] = useState({
    id: '',
    name: '',
    type: 'Mid-Term',
    examDate: getTodayIso(),
    session: settings.academicSession,
    classIds: [] as string[],
    subjects: [] as string[],
    maxMarks: 100,
    passingMarks: 40,
    status: 'open' as ExamStatus,
  });
  const [savingExam, setSavingExam] = useState(false);
  const [deleteExam, setDeleteExam] = useState<Examination | null>(null);

  const [drafts, setDrafts] = useState<
    Record<string, { obtainedMarks: string; isAbsent: boolean; remarks: string }>
  >({});
  const [savingMarks, setSavingMarks] = useState(false);

  const selectedExam = examinations.find((e) => e.id === selectedExamId) || examinations[0];

  const availableClasses = useMemo(() => {
    const base = selectedExam
      ? classes.filter((c) => selectedExam.classIds.includes(c.id))
      : classes;
    if (allowedClassIds && allowedClassIds.length > 0) {
      return base.filter((c) => allowedClassIds.includes(c.id));
    }
    return base;
  }, [classes, selectedExam, allowedClassIds]);

  const availableSubjects = useMemo(() => {
    const base = selectedExam?.subjects || subjects.map((s) => s.name);
    if (!isAdmin && allowedSubjects && allowedSubjects.length > 0) {
      return base.filter((sub) => allowedSubjects.includes(sub));
    }
    return base;
  }, [selectedExam, subjects, isAdmin, allowedSubjects]);

  useEffect(() => {
    if (selectedExam && (!classId || !availableClasses.some((c) => c.id === classId))) {
      setClassId(availableClasses[0]?.id || '');
    }
  }, [selectedExam, availableClasses, classId]);

  useEffect(() => {
    if (availableSubjects.length > 0 && !availableSubjects.includes(subject)) {
      setSubject(availableSubjects[0]);
    }
  }, [availableSubjects, subject]);

  const examStudents = useMemo(
    () =>
      students.filter(
        (s) =>
          s.status === 'active' &&
          s.classId === classId &&
          (!section || s.section === section)
      ),
    [students, classId, section]
  );

  useEffect(() => {
    const next: Record<string, { obtainedMarks: string; isAbsent: boolean; remarks: string }> = {};
    for (const s of examStudents) {
      const m = marks.find(
        (x) =>
          x.examId === selectedExam?.id &&
          x.studentId === s.id &&
          x.subject === subject
      );
      next[s.id] = {
        obtainedMarks: m ? String(m.obtainedMarks) : '',
        isAbsent: Boolean(m?.isAbsent),
        remarks: m?.remarks || '',
      };
    }
    setDrafts(next);
  }, [examStudents, marks, selectedExam?.id, subject]);

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examForm.name.trim() || examForm.classIds.length === 0 || examForm.subjects.length === 0) {
      onNotify('error', 'Exam name, at least one class, and at least one subject are required.');
      return;
    }
    setSavingExam(true);
    try {
      const now = new Date().toISOString();
      const existing = examinations.find((x) => x.id === examForm.id);
      const id = examForm.id || sanitizeId(`exam_${examForm.name}_${Date.now()}`);
      const maxM = Math.max(1, Number(examForm.maxMarks) || 100);
      const passM = Math.min(maxM, Math.max(0, Number(examForm.passingMarks) || 40));
      const record: Examination = {
        id,
        name: examForm.name.trim(),
        type: examForm.type.trim() || 'Term Exam',
        examDate: examForm.examDate,
        session: examForm.session.trim() || settings.academicSession,
        classIds: examForm.classIds,
        sections: [],
        subjects: examForm.subjects,
        maxMarks: maxM,
        passingMarks: passM,
        status: examForm.status,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await upsertDocument('examinations', record);
      await logAudit({
        action: examForm.id ? 'Updated Examination' : 'Created Examination',
        module: 'Examinations',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${record.name} (${record.status})`,
      });
      await onRefresh();
      setSelectedExamId(id);
      setExamFormOpen(false);
      onNotify('success', `Examination "${record.name}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save exam.');
    } finally {
      setSavingExam(false);
    }
  };

  const handleSaveMarks = async () => {
    if (!selectedExam || !subject || examStudents.length === 0) return;
    if (selectedExam.status === 'locked' && !isAdmin) {
      onNotify('error', 'This examination is locked.');
      return;
    }

    const maxM = selectedExam.maxMarks || 100;
    const passM = selectedExam.passingMarks || 40;
    const items: MarkRecord[] = [];
    const now = new Date().toISOString();

    for (const st of examStudents) {
      const d = drafts[st.id];
      if (!d) continue;
      if (!d.isAbsent && d.obtainedMarks === '') continue;
      const numeric = d.isAbsent ? 0 : Number(d.obtainedMarks);
      if (Number.isNaN(numeric) || numeric < 0 || numeric > maxM) {
        onNotify('error', `Invalid marks for ${st.studentName}. Must be between 0 and ${maxM}.`);
        return;
      }
      const existing = marks.find(
        (x) =>
          x.examId === selectedExam.id &&
          x.studentId === st.id &&
          x.subject === subject
      );
      items.push({
        id: sanitizeId(`${selectedExam.id}_${st.id}_${subject}`),
        examId: selectedExam.id,
        studentId: st.id,
        studentName: st.studentName,
        registrationNo: st.registrationNo,
        classId: st.classId,
        section: st.section,
        subject,
        maxMarks: maxM,
        passingMarks: passM,
        obtainedMarks: numeric,
        isAbsent: d.isAbsent,
        remarks: d.remarks.slice(0, 240),
        enteredBy: currentUser.displayName,
        status: selectedExam.status === 'locked' ? 'locked' : 'submitted',
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      });
    }

    if (items.length === 0) {
      onNotify('info', 'Enter at least one student mark before saving.');
      return;
    }

    setSavingMarks(true);
    try {
      await batchUpsertDocuments('marks', items);
      await logAudit({
        action: 'Saved Examination Marks',
        module: 'Examinations',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${selectedExam.name} · ${subject} (${items.length} students)`,
      });
      await onRefresh();
      onNotify('success', `Saved marks for ${items.length} students in ${subject}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save marks.');
    } finally {
      setSavingMarks(false);
    }
  };

  const selectedClass = classes.find((c) => c.id === classId);

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Exam Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Examinations &amp; Marks Entry</h2>
          <p className="text-xs text-slate-500">
            Configure terms, enter subject-wise marks, and publish A4 result cards.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {selectedExam && (
            <button
              type="button"
              onClick={() => onOpenResultCards(selectedExam.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 text-xs font-semibold cursor-pointer"
            >
              <FileCheck2 className="w-4 h-4" />
              Open Result Cards
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setExamForm({
                  id: '',
                  name: '',
                  type: 'Mid-Term',
                  examDate: getTodayIso(),
                  session: settings.academicSession,
                  classIds: classes.map((c) => c.id),
                  subjects: subjects.map((s) => s.name),
                  maxMarks: 100,
                  passingMarks: 40,
                  status: 'open',
                });
                setExamFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Examination
            </button>
          )}
        </div>
      </div>

      {/* Exam List Strip */}
      {examinations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No examinations created yet. {isAdmin ? 'Click "Create Examination" to start.' : 'Ask the Admin to schedule an exam.'}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {examinations.map((ex) => {
              const active = selectedExam?.id === ex.id;
              return (
                <div
                  key={ex.id}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedExamId(ex.id)}
                    className="cursor-pointer"
                  >
                    {ex.name} · <span className="capitalize opacity-85">{ex.status}</span>
                  </button>
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setExamForm({
                            id: ex.id,
                            name: ex.name,
                            type: ex.type,
                            examDate: ex.examDate || '',
                            session: ex.session,
                            classIds: ex.classIds,
                            subjects: ex.subjects,
                            maxMarks: ex.maxMarks,
                            passingMarks: ex.passingMarks,
                            status: ex.status,
                          });
                          setExamFormOpen(true);
                        }}
                        className="opacity-80 hover:opacity-100 cursor-pointer"
                        title="Edit Exam"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteExam(ex)}
                        className="opacity-80 hover:opacity-100 cursor-pointer"
                        title="Delete Exam"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Marks Entry Filter Bar */}
          {selectedExam && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Class</label>
                <select
                  value={classId}
                  onChange={(e) => {
                    setClassId(e.target.value);
                    setSection('');
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {availableClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Section</label>
                <select
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">All Sections</option>
                  {selectedClass?.sections?.map((sec) => (
                    <option key={sec} value={sec}>
                      Section {sec}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Subject</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {availableSubjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={savingMarks || (selectedExam.status === 'locked' && !isAdmin)}
                onClick={handleSaveMarks}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {savingMarks ? 'Saving...' : 'Save Marks'}
              </button>
            </div>
          )}

          {/* Marks Grid */}
          {selectedExam && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                <span>
                  Max Marks: <strong className="tabular-nums">{selectedExam.maxMarks}</strong> · Passing:{' '}
                  <strong className="tabular-nums">{selectedExam.passingMarks}</strong>
                </span>
                <span>{examStudents.length} students</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4">Reg No</th>
                      <th className="py-2.5 px-4">Student Name</th>
                      <th className="py-2.5 px-4">Obtained Marks</th>
                      <th className="py-2.5 px-4">Absent</th>
                      <th className="py-2.5 px-4">Grade Preview</th>
                      <th className="py-2.5 px-4">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {examStudents.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-500">
                          No students found in this class/section.
                        </td>
                      </tr>
                    ) : (
                      examStudents.map((st) => {
                        const d = drafts[st.id] || {
                          obtainedMarks: '',
                          isAbsent: false,
                          remarks: '',
                        };
                        const num = Number(d.obtainedMarks);
                        const pct =
                          !d.isAbsent && d.obtainedMarks !== '' && !Number.isNaN(num)
                            ? (num / selectedExam.maxMarks) * 100
                            : null;
                        const gr =
                          pct !== null
                            ? computeGrade(pct, settings.grades || DEFAULT_GRADES).grade
                            : '—';
                        return (
                          <tr key={st.id}>
                            <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                              {st.registrationNo}
                            </td>
                            <td className="py-2.5 px-4 font-semibold text-slate-900">
                              {st.studentName}
                            </td>
                            <td className="py-2.5 px-4">
                              <input
                                type="number"
                                min={0}
                                max={selectedExam.maxMarks}
                                disabled={d.isAbsent || (selectedExam.status === 'locked' && !isAdmin)}
                                value={d.isAbsent ? '' : d.obtainedMarks}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [st.id]: { ...d, obtainedMarks: e.target.value },
                                  }))
                                }
                                placeholder={`0–${selectedExam.maxMarks}`}
                                className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm tabular-nums disabled:bg-slate-100"
                              />
                            </td>
                            <td className="py-2.5 px-4">
                              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                                <input
                                  type="checkbox"
                                  disabled={selectedExam.status === 'locked' && !isAdmin}
                                  checked={d.isAbsent}
                                  onChange={(e) =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [st.id]: { ...d, isAbsent: e.target.checked },
                                    }))
                                  }
                                />
                                AB
                              </label>
                            </td>
                            <td className="py-2.5 px-4 font-mono text-xs font-bold text-emerald-700">
                              {d.isAbsent ? 'AB' : pct !== null ? `${gr} (${pct.toFixed(0)}%)` : '—'}
                            </td>
                            <td className="py-2.5 px-4">
                              <input
                                type="text"
                                disabled={selectedExam.status === 'locked' && !isAdmin}
                                value={d.remarks}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [st.id]: { ...d, remarks: e.target.value },
                                  }))
                                }
                                placeholder="Optional"
                                className="w-full max-w-xs px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Exam Create/Edit Modal */}
      {examFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {examForm.id ? 'Edit Examination' : 'Create Examination'}
              </h3>
              <button type="button" onClick={() => setExamFormOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveExam} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Exam Name *</label>
                <input
                  required
                  value={examForm.name}
                  onChange={(e) => setExamForm({ ...examForm, name: e.target.value })}
                  placeholder="e.g. First Term Examination 2026"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                  <input
                    value={examForm.type}
                    onChange={(e) => setExamForm({ ...examForm, type: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Exam Date</label>
                  <input
                    type="date"
                    value={examForm.examDate}
                    onChange={(e) => setExamForm({ ...examForm, examDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Marks</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={examForm.maxMarks}
                    onChange={(e) => setExamForm({ ...examForm, maxMarks: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Passing</label>
                  <input
                    type="number"
                    min={0}
                    value={examForm.passingMarks}
                    onChange={(e) => setExamForm({ ...examForm, passingMarks: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={examForm.status}
                    onChange={(e) => setExamForm({ ...examForm, status: e.target.value as ExamStatus })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="draft">Draft</option>
                    <option value="open">Open</option>
                    <option value="submitted">Submitted</option>
                    <option value="approved">Approved</option>
                    <option value="locked">Locked</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Target Classes *</label>
                <div className="flex flex-wrap gap-1.5 p-2 border border-slate-200 rounded-lg">
                  {classes.map((c) => {
                    const active = examForm.classIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setExamForm((prev) => ({
                            ...prev,
                            classIds: active
                              ? prev.classIds.filter((id) => id !== c.id)
                              : [...prev.classIds, c.id],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer border ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Subjects *</label>
                <div className="flex flex-wrap gap-1.5 p-2 border border-slate-200 rounded-lg max-h-32 overflow-y-auto">
                  {subjects.map((s) => {
                    const active = examForm.subjects.includes(s.name);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          setExamForm((prev) => ({
                            ...prev,
                            subjects: active
                              ? prev.subjects.filter((n) => n !== s.name)
                              : [...prev.subjects, s.name],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer border ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setExamFormOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingExam}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                >
                  {savingExam ? 'Saving...' : 'Save Exam'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteExam)}
        title="Delete Examination"
        description={`Delete "${deleteExam?.name}"? Existing mark entries will remain in storage unless removed separately.`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleteExam) return;
          await removeDocument('examinations', deleteExam.id);
          await onRefresh();
          setDeleteExam(null);
          onNotify('success', 'Examination deleted.');
        }}
        onCancel={() => setDeleteExam(null)}
      />
    </div>
  );
};
