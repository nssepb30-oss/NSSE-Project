import React, { useEffect, useMemo, useState } from 'react';
import { Save, Lock, Unlock, FileSpreadsheet } from 'lucide-react';
import { batchUpsertDocuments, logAudit } from '../lib/dataService';
import { exportRowsToExcel } from '../lib/excelUtils';
import { getCurrentMonthIso, getTodayIso, sanitizeId } from '../lib/constants';
import type {
  AttendanceStatus,
  ErpUser,
  StaffAttendance,
  StaffRecord,
} from '../types';

interface StaffAttendanceViewProps {
  currentUser: ErpUser;
  staff: StaffRecord[];
  staffAttendance: StaffAttendance[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const StaffAttendanceView: React.FC<StaffAttendanceViewProps> = ({
  currentUser,
  staff,
  staffAttendance,
  onRefresh,
  onNotify,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const [date, setDate] = useState(getTodayIso());
  const [month, setMonth] = useState(getCurrentMonthIso());
  const [mode, setMode] = useState<'daily' | 'monthly'>('daily');
  const [drafts, setDrafts] = useState<Record<string, { status: AttendanceStatus; remarks: string }>>({});
  const [saving, setSaving] = useState(false);

  const scopedStaff = useMemo(() => {
    const active = staff.filter((s) => s.employmentStatus === 'active');
    if (isAdmin) return active;
    return active.filter((s) => s.id === currentUser.linkedEntityId);
  }, [staff, isAdmin, currentUser.linkedEntityId]);

  const existingForDate = useMemo(() => {
    const map = new Map<string, StaffAttendance>();
    staffAttendance.forEach((a) => {
      if (a.date === date) map.set(a.staffId, a);
    });
    return map;
  }, [staffAttendance, date]);

  const isLocked = scopedStaff.some((s) => existingForDate.get(s.id)?.isLocked);

  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    for (const s of scopedStaff) {
      const ex = existingForDate.get(s.id);
      next[s.id] = { status: ex?.status || 'present', remarks: ex?.remarks || '' };
    }
    setDrafts(next);
  }, [scopedStaff, existingForDate]);

  const handleSave = async (lockAfter?: boolean) => {
    if (!isAdmin) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const targetLock = lockAfter !== undefined ? lockAfter : isLocked;
      const items: StaffAttendance[] = scopedStaff.map((s) => {
        const d = drafts[s.id] || { status: 'present', remarks: '' };
        const ex = existingForDate.get(s.id);
        return {
          id: sanitizeId(`${date}_${s.id}`),
          date,
          month: date.slice(0, 7),
          staffId: s.id,
          employeeName: s.employeeName,
          staffIdCode: s.staffIdCode,
          status: d.status,
          remarks: d.remarks.slice(0, 240),
          markedBy: currentUser.displayName,
          isLocked: targetLock,
          createdAt: ex?.createdAt || now,
          updatedAt: now,
        };
      });
      await batchUpsertDocuments('staff_attendance', items);
      await logAudit({
        action: 'Saved Staff Attendance',
        module: 'Staff Attendance',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `Marked ${items.length} staff members for ${date}`,
      });
      await onRefresh();
      onNotify('success', `Staff attendance saved for ${date}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  const monthlyRows = useMemo(() => {
    return scopedStaff.map((s) => {
      const recs = staffAttendance.filter((a) => a.staffId === s.id && a.month === month);
      const p = recs.filter((a) => a.status === 'present').length;
      const l = recs.filter((a) => a.status === 'late').length;
      const ab = recs.filter((a) => a.status === 'absent').length;
      const lv = recs.filter((a) => a.status === 'leave').length;
      const pct = recs.length > 0 ? Math.round(((p + l) / recs.length) * 100) : 0;
      return { staff: s, p, l, ab, lv, pct };
    });
  }, [scopedStaff, staffAttendance, month]);

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setMode('daily')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'daily' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            Daily Register
          </button>
          <button
            type="button"
            onClick={() => setMode('monthly')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'monthly' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            Monthly Summary
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            exportRowsToExcel(
              monthlyRows.map((r) => ({
                Month: month,
                'Staff ID': r.staff.staffIdCode,
                Name: r.staff.employeeName,
                Present: r.p,
                Late: r.l,
                Absent: r.ab,
                Leave: r.lv,
                'Rate %': `${r.pct}%`,
              })),
              `staff_attendance_${month}.xlsx`
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer w-fit"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
          Export Excel
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">
            {mode === 'daily' ? 'Date' : 'Month'}
          </label>
          {mode === 'daily' ? (
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          ) : (
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          )}
        </div>
        {mode === 'daily' && isAdmin && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Attendance'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(!isLocked)}
              className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
              title={isLocked ? 'Unlock' : 'Lock'}
            >
              {isLocked ? <Unlock className="w-4 h-4 text-amber-600" /> : <Lock className="w-4 h-4" />}
            </button>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {mode === 'daily' ? (
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-3 px-4">Staff ID</th>
                  <th className="py-3 px-4">Employee Name</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedStaff.map((s) => {
                  const entry = drafts[s.id] || { status: 'present', remarks: '' };
                  return (
                    <tr key={s.id}>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{s.staffIdCode}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{s.employeeName}</td>
                      <td className="py-2.5 px-4">
                        {isAdmin ? (
                          <div className="inline-flex gap-1">
                            {(['present', 'absent', 'leave', 'late'] as AttendanceStatus[]).map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [s.id]: { ...entry, status: st },
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize border cursor-pointer ${
                                  entry.status === st
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : 'bg-white text-slate-600 border-slate-200'
                                }`}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="capitalize font-semibold text-emerald-700">
                            {existingForDate.get(s.id)?.status || 'Not marked'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        {isAdmin ? (
                          <input
                            value={entry.remarks}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [s.id]: { ...entry, remarks: e.target.value },
                              }))
                            }
                            placeholder="Optional note"
                            className="w-full max-w-xs px-2.5 py-1 rounded-md border border-slate-200 text-xs"
                          />
                        ) : (
                          <span className="text-xs text-slate-500">
                            {existingForDate.get(s.id)?.remarks || '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-3 px-4">Staff ID</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4 text-right">Present</th>
                  <th className="py-3 px-4 text-right">Late</th>
                  <th className="py-3 px-4 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Leave</th>
                  <th className="py-3 px-4 text-right">Rate %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyRows.map((r) => (
                  <tr key={r.staff.id}>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{r.staff.staffIdCode}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.staff.employeeName}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-emerald-700 font-semibold">{r.p}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-sky-700">{r.l}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-rose-600">{r.ab}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-amber-600">{r.lv}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold">{r.pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
