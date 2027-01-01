import React, { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { logAudit, removeDocument, upsertDocument } from '../lib/dataService';
import { DAYS_OF_WEEK, sanitizeId } from '../lib/constants';
import type {
  ClassRecord,
  DayOfWeek,
  ErpUser,
  StaffRecord,
  SubjectRecord,
  TimetableSlot,
} from '../types';

interface TimetableViewProps {
  currentUser: ErpUser;
  staffProfile?: StaffRecord;
  classes: ClassRecord[];
  subjects: SubjectRecord[];
  staff: StaffRecord[];
  timetables: TimetableSlot[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const TimetableView: React.FC<TimetableViewProps> = ({
  currentUser,
  staffProfile,
  classes,
  subjects,
  staff,
  timetables,
  onRefresh,
  onNotify,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const [filterClass, setFilterClass] = useState(classes[0]?.id || '');
  const [formOpen, setFormOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TimetableSlot | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    classId: classes[0]?.id || '',
    section: classes[0]?.sections?.[0] || 'A',
    dayOfWeek: 'Monday' as DayOfWeek,
    periodNumber: 1,
    startTime: '08:00',
    endTime: '08:40',
    subject: subjects[0]?.name || '',
    staffId: staff[0]?.id || '',
    room: '',
  });

  const visibleSlots = useMemo(() => {
    if (!isAdmin && staffProfile) {
      return timetables.filter((t) => t.staffId === staffProfile.id);
    }
    return timetables.filter((t) => !filterClass || t.classId === filterClass);
  }, [timetables, isAdmin, staffProfile, filterClass]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.classId || !form.subject.trim()) {
      onNotify('error', 'Class and Subject are required.');
      return;
    }
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === form.classId);
      const st = staff.find((s) => s.id === form.staffId);
      const record: TimetableSlot = {
        id: sanitizeId(`tt_${form.classId}_${form.dayOfWeek}_${form.periodNumber}_${Date.now()}`),
        classId: form.classId,
        className: cls?.name || '',
        section: form.section.trim(),
        dayOfWeek: form.dayOfWeek,
        periodNumber: Math.min(12, Math.max(1, Number(form.periodNumber) || 1)),
        startTime: form.startTime,
        endTime: form.endTime,
        subject: form.subject.trim(),
        staffId: form.staffId,
        staffName: st?.employeeName || '',
        room: form.room.trim(),
        createdAt: new Date().toISOString(),
      };
      await upsertDocument('timetables', record);
      await logAudit({
        action: 'Added Timetable Slot',
        module: 'Timetable',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${record.className} · ${record.dayOfWeek} P${record.periodNumber} · ${record.subject}`,
      });
      await onRefresh();
      setFormOpen(false);
      onNotify('success', 'Timetable slot added.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save slot.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {isAdmin ? (
            <select
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          ) : (
            <p className="text-sm font-semibold text-slate-700">My Weekly Teaching Schedule</p>
          )}
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setForm({
                classId: filterClass || classes[0]?.id || '',
                section: classes[0]?.sections?.[0] || 'A',
                dayOfWeek: 'Monday',
                periodNumber: 1,
                startTime: '08:00',
                endTime: '08:40',
                subject: subjects[0]?.name || '',
                staffId: staff[0]?.id || '',
                room: '',
              });
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer w-fit"
          >
            <Plus className="w-4 h-4" />
            Add Period Slot
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {DAYS_OF_WEEK.map((day) => {
          const daySlots = visibleSlots
            .filter((s) => s.dayOfWeek === day)
            .sort((a, b) => a.periodNumber - b.periodNumber);
          return (
            <div key={day} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">{day}</h3>
                <span className="text-xs text-slate-500 tabular-nums">{daySlots.length} periods</span>
              </div>
              {daySlots.length === 0 ? (
                <p className="p-4 text-xs text-slate-400">No periods scheduled.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {daySlots.map((slot) => (
                    <div key={slot.id} className="p-3.5 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          P{slot.periodNumber} · {slot.subject}
                        </p>
                        <p className="text-xs text-slate-600">
                          {slot.className} {slot.section ? `- ${slot.section}` : ''}{' '}
                          {slot.staffName ? `· ${slot.staffName}` : ''}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                          {slot.startTime || ''}{slot.endTime ? `–${slot.endTime}` : ''}{' '}
                          {slot.room ? `· Room ${slot.room}` : ''}
                        </p>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(slot)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">Add Timetable Period</h3>
              <button type="button" onClick={() => setFormOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
                  <select required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                    {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
                  <input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Day</label>
                  <select value={form.dayOfWeek} onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value as DayOfWeek })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                    {DAYS_OF_WEEK.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Period (1–12)</label>
                  <input type="number" min={1} max={12} value={form.periodNumber} onChange={(e) => setForm({ ...form, periodNumber: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
                  <input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
                  <input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject *</label>
                <input required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} list="tt-subj" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                <datalist id="tt-subj">
                  {subjects.map((s) => <option key={s.id} value={s.name} />)}
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Teacher</label>
                  <select value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                    <option value="">Unassigned</option>
                    {staff.map((s) => <option key={s.id} value={s.id}>{s.employeeName}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Room</label>
                  <input value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} placeholder="e.g. 102" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer">
                  {saving ? 'Saving...' : 'Save Slot'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Timetable Slot"
        description={`Remove ${deleteTarget?.dayOfWeek} Period ${deleteTarget?.periodNumber} (${deleteTarget?.subject})?`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleteTarget) return;
          await removeDocument('timetables', deleteTarget.id);
          await onRefresh();
          setDeleteTarget(null);
          onNotify('success', 'Slot removed.');
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
