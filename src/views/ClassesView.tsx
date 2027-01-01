import React, { useState } from 'react';
import { Plus, Pencil, Trash2, X, BookOpen, Layers } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { logAudit, removeDocument, upsertDocument } from '../lib/dataService';
import { sanitizeId } from '../lib/constants';
import type { ClassRecord, ErpUser, StaffRecord, SubjectRecord } from '../types';

interface ClassesViewProps {
  currentUser: ErpUser;
  classes: ClassRecord[];
  subjects: SubjectRecord[];
  staff: StaffRecord[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const ClassesView: React.FC<ClassesViewProps> = ({
  currentUser,
  classes,
  subjects,
  staff,
  onRefresh,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'classes' | 'subjects'>('classes');

  // Class modal state
  const [classOpen, setClassOpen] = useState(false);
  const [clsForm, setClsForm] = useState({
    id: '',
    name: '',
    code: '',
    order: 1,
    inChargeStaffId: '',
    sectionsText: 'A, B',
    selectedSubjects: [] as string[],
    isActive: true,
  });

  // Subject modal state
  const [subjOpen, setSubjOpen] = useState(false);
  const [subjForm, setSubjForm] = useState({
    id: '',
    name: '',
    code: '',
    maxMarksDefault: 100,
    passingMarksDefault: 40,
    weightage: 100,
    isActive: true,
  });

  const [saving, setSaving] = useState(false);
  const [deleteClass, setDeleteClass] = useState<ClassRecord | null>(null);
  const [deleteSubject, setDeleteSubject] = useState<SubjectRecord | null>(null);

  const openAddClass = () => {
    setClsForm({
      id: '',
      name: '',
      code: '',
      order: classes.length + 1,
      inChargeStaffId: '',
      sectionsText: 'A, B',
      selectedSubjects: subjects.slice(0, 5).map((s) => s.name),
      isActive: true,
    });
    setClassOpen(true);
  };

  const openEditClass = (c: ClassRecord) => {
    setClsForm({
      id: c.id,
      name: c.name,
      code: c.code,
      order: c.order,
      inChargeStaffId: c.inChargeStaffId || '',
      sectionsText: (c.sections || []).join(', '),
      selectedSubjects: c.subjects || [],
      isActive: c.isActive,
    });
    setClassOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clsForm.name.trim() || !clsForm.code.trim()) {
      onNotify('error', 'Class name and code are required.');
      return;
    }
    const sections = clsForm.sectionsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    if (sections.length === 0) {
      onNotify('error', 'Please enter at least one section (e.g. A).');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const existing = classes.find((c) => c.id === clsForm.id);
      const record: ClassRecord = {
        id: clsForm.id || sanitizeId(`cls_${clsForm.code}_${Date.now()}`),
        name: clsForm.name.trim(),
        code: clsForm.code.trim().toUpperCase(),
        order: Number(clsForm.order) || 1,
        inChargeStaffId: clsForm.inChargeStaffId,
        sections,
        subjects: clsForm.selectedSubjects.slice(0, 30),
        isActive: clsForm.isActive,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await upsertDocument('classes', record);
      await logAudit({
        action: clsForm.id ? 'Updated Class' : 'Created Class',
        module: 'Classes & Subjects',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${record.name} (${record.sections.join(', ')})`,
      });
      await onRefresh();
      setClassOpen(false);
      onNotify('success', `Class "${record.name}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save class.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjForm.name.trim() || !subjForm.code.trim()) {
      onNotify('error', 'Subject name and code are required.');
      return;
    }
    const maxM = Number(subjForm.maxMarksDefault) || 100;
    const passM = Math.min(maxM, Math.max(0, Number(subjForm.passingMarksDefault) || 0));

    setSaving(true);
    try {
      const existing = subjects.find((s) => s.id === subjForm.id);
      const record: SubjectRecord = {
        id: subjForm.id || sanitizeId(`subj_${subjForm.code}_${Date.now()}`),
        name: subjForm.name.trim(),
        code: subjForm.code.trim().toUpperCase(),
        maxMarksDefault: maxM,
        passingMarksDefault: passM,
        weightage: Math.min(100, Math.max(0, Number(subjForm.weightage) || 100)),
        isActive: subjForm.isActive,
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      await upsertDocument('subjects', record);
      await logAudit({
        action: subjForm.id ? 'Updated Subject' : 'Created Subject',
        module: 'Classes & Subjects',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${record.name} (${record.code})`,
      });
      await onRefresh();
      setSubjOpen(false);
      onNotify('success', `Subject "${record.name}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save subject.');
    } finally {
      setSaving(false);
    }
  };

  const toggleClassSubject = (name: string) => {
    setClsForm((prev) => ({
      ...prev,
      selectedSubjects: prev.selectedSubjects.includes(name)
        ? prev.selectedSubjects.filter((s) => s !== name)
        : [...prev.selectedSubjects, name],
    }));
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setSubTab('classes')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === 'classes' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Layers className="w-4 h-4" />
            Classes &amp; Sections ({classes.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('subjects')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === 'subjects' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Subjects Catalog ({subjects.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            subTab === 'classes'
              ? openAddClass()
              : (() => {
                  setSubjForm({
                    id: '',
                    name: '',
                    code: '',
                    maxMarksDefault: 100,
                    passingMarksDefault: 40,
                    weightage: 100,
                    isActive: true,
                  });
                  setSubjOpen(true);
                })()
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer w-fit"
        >
          <Plus className="w-4 h-4" />
          {subTab === 'classes' ? 'Add Class' : 'Add Subject'}
        </button>
      </div>

      {subTab === 'classes' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {classes.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No classes created yet. Click &quot;Add Class&quot; to get started.
            </div>
          ) : (
            classes.map((cls) => {
              const inCharge = staff.find((s) => s.id === cls.inChargeStaffId);
              return (
                <div
                  key={cls.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">{cls.name}</h3>
                        <p className="text-xs font-mono text-slate-500">
                          Code: {cls.code} · Order: {cls.order} ·{' '}
                          <span className={cls.isActive ? 'text-emerald-700' : 'text-slate-400'}>
                            {cls.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditClass(cls)}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-sky-700 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteClass(cls)}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                      <p>
                        <span className="font-semibold text-slate-700">Sections:</span>{' '}
                        {cls.sections?.join(', ') || '—'}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-700">In-Charge:</span>{' '}
                        {inCharge?.employeeName || 'Not assigned'}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-700">Subjects ({cls.subjects?.length || 0}):</span>{' '}
                        {cls.subjects?.join(', ') || 'None'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-3 px-4">Subject Name</th>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4 text-right">Max Marks</th>
                  <th className="py-3 px-4 text-right">Passing Marks</th>
                  <th className="py-3 px-4 text-right">Weightage %</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No subjects in catalog yet.
                    </td>
                  </tr>
                ) : (
                  subjects.map((sub) => (
                    <tr key={sub.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{sub.name}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">{sub.code}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{sub.maxMarksDefault}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{sub.passingMarksDefault}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{sub.weightage ?? 100}%</td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span className={sub.isActive ? 'text-emerald-700' : 'text-slate-400'}>
                          {sub.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSubjForm({
                                id: sub.id,
                                name: sub.name,
                                code: sub.code,
                                maxMarksDefault: sub.maxMarksDefault,
                                passingMarksDefault: sub.passingMarksDefault,
                                weightage: sub.weightage ?? 100,
                                isActive: sub.isActive,
                              });
                              setSubjOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-sky-700 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteSubject(sub)}
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Class Modal */}
      {classOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {clsForm.id ? 'Edit Class' : 'Add Class'}
              </h3>
              <button type="button" onClick={() => setClassOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveClass} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Class Name *</label>
                  <input
                    required
                    value={clsForm.name}
                    onChange={(e) => setClsForm({ ...clsForm, name: e.target.value })}
                    placeholder="e.g. Class 9"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Code *</label>
                  <input
                    required
                    value={clsForm.code}
                    onChange={(e) => setClsForm({ ...clsForm, code: e.target.value })}
                    placeholder="e.g. C9"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Sort Order</label>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={clsForm.order}
                    onChange={(e) => setClsForm({ ...clsForm, order: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Class In-Charge</label>
                  <select
                    value={clsForm.inChargeStaffId}
                    onChange={(e) => setClsForm({ ...clsForm, inChargeStaffId: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">None</option>
                    {staff.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.employeeName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sections (comma separated) *
                </label>
                <input
                  required
                  value={clsForm.sectionsText}
                  onChange={(e) => setClsForm({ ...clsForm, sectionsText: e.target.value })}
                  placeholder="A, B, C"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Assigned Subjects
                </label>
                {subjects.length === 0 ? (
                  <p className="text-xs text-slate-500">Add subjects in the Subjects Catalog tab first.</p>
                ) : (
                  <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-2 border border-slate-200 rounded-lg">
                    {subjects.map((sub) => {
                      const active = clsForm.selectedSubjects.includes(sub.name);
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => toggleClassSubject(sub.name)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer border ${
                            active
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {sub.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={clsForm.isActive}
                  onChange={(e) => setClsForm({ ...clsForm, isActive: e.target.checked })}
                />
                Class is active
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setClassOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Class'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Subject Modal */}
      {subjOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {subjForm.id ? 'Edit Subject' : 'Add Subject'}
              </h3>
              <button type="button" onClick={() => setSubjOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveSubject} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject Name *</label>
                <input
                  required
                  value={subjForm.name}
                  onChange={(e) => setSubjForm({ ...subjForm, name: e.target.value })}
                  placeholder="e.g. Mathematics"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Code *</label>
                <input
                  required
                  value={subjForm.code}
                  onChange={(e) => setSubjForm({ ...subjForm, code: e.target.value })}
                  placeholder="e.g. MATH"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Marks</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={subjForm.maxMarksDefault}
                    onChange={(e) => setSubjForm({ ...subjForm, maxMarksDefault: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Passing</label>
                  <input
                    type="number"
                    min={0}
                    value={subjForm.passingMarksDefault}
                    onChange={(e) => setSubjForm({ ...subjForm, passingMarksDefault: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Weight %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={subjForm.weightage}
                    onChange={(e) => setSubjForm({ ...subjForm, weightage: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={subjForm.isActive}
                  onChange={(e) => setSubjForm({ ...subjForm, isActive: e.target.checked })}
                />
                Subject is active
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSubjOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteClass)}
        title="Delete Class"
        description={`Delete "${deleteClass?.name}"? Existing student records will retain their classId.`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleteClass) return;
          await removeDocument('classes', deleteClass.id);
          await onRefresh();
          setDeleteClass(null);
          onNotify('success', 'Class deleted.');
        }}
        onCancel={() => setDeleteClass(null)}
      />
      <ConfirmModal
        open={Boolean(deleteSubject)}
        title="Delete Subject"
        description={`Delete "${deleteSubject?.name}" from the subject catalog?`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleteSubject) return;
          await removeDocument('subjects', deleteSubject.id);
          await onRefresh();
          setDeleteSubject(null);
          onNotify('success', 'Subject deleted.');
        }}
        onCancel={() => setDeleteSubject(null)}
      />
    </div>
  );
};
