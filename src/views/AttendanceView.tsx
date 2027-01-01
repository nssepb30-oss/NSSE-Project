import React, { useEffect, useMemo, useState } from 'react';
import { Save, Lock, Unlock, FileSpreadsheet, FileText } from 'lucide-react';
import { batchUpsertDocuments, logAudit } from '../lib/dataService';
import { exportRowsToCsv, exportRowsToExcel } from '../lib/excelUtils';
import { exportTableToPdf } from '../lib/pdfExport';
import { getCurrentMonthIso, getTodayIso, sanitizeId } from '../lib/constants';
import type {
  AttendanceStatus,
  ClassRecord,
  ErpUser,
  SchoolSettings,
  StudentAttendance,
  StudentRecord,
} from '../types';

interface AttendanceViewProps {
  settings: SchoolSettings;
  currentUser: ErpUser;
  classes: ClassRecord[];
  students: StudentRecord[];
  studentAttendance: StudentAttendance[];
  allowedClassIds?: string[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  settings,
  currentUser,
  classes,
  students,
  studentAttendance,
  allowedClassIds,
  onRefresh,
  onNotify,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const visibleClasses = useMemo(
    () =>
      allowedClassIds && allowedClassIds.length > 0
        ? classes.filter((c) => allowedClassIds.includes(c.id))
        : classes,
    [classes, allowedClassIds]
  );

  const [mode, setMode] = useState<'daily' | 'monthly'>('daily');
  const [date, setDate] = useState(getTodayIso());
  const [month, setMonth] = useState(getCurrentMonthIso());
  const [classId, setClassId] = useState(visibleClasses[0]?.id || '');
  const [section, setSection] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { status: AttendanceStatus; remarks: string }>>({});
  const [saving, setSaving] = useState(false);

  const selectedClass = visibleClasses.find((c) => c.id === classId);
  const classStudents = useMemo(
    () =>
      students.filter(
        (s) =>
          s.status === 'active' &&
          s.classId === classId &&
          (!section || s.section === section)
      ),
    [students, classId, section]
  );

  const existingForDate = useMemo(() => {
    const map = new Map<string, StudentAttendance>();
    studentAttendance.forEach((a) => {
      if (a.date === date && a.classId === classId) {
        map.set(a.studentId, a);
      }
    });
    return map;
  }, [studentAttendance, date, classId]);

  const isLocked = useMemo(() => {
    if (classStudents.length === 0) return false;
    return classStudents.some((s) => existingForDate.get(s.id)?.isLocked);
  }, [classStudents, existingForDate]);

  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    for (const s of classStudents) {
      const ex = existingForDate.get(s.id);
      next[s.id] = {
        status: ex?.status || 'present',
        remarks: ex?.remarks || '',
      };
    }
    setDrafts(next);
  }, [classStudents, existingForDate]);

  const markAll = (status: AttendanceStatus) => {
    if (isLocked && !isAdmin) return;
    const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    for (const s of classStudents) {
      next[s.id] = { status, remarks: drafts[s.id]?.remarks || '' };
    }
    setDrafts(next);
  };

  const handleSave = async (lockAfter?: boolean) => {
    if (classStudents.length === 0) {
      onNotify('info', 'No active students in this class/section.');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const targetLock = lockAfter !== undefined ? lockAfter : isLocked;
      const items: StudentAttendance[] = classStudents.map((s) => {
        const d = drafts[s.id] || { status: 'present', remarks: '' };
        const ex = existingForDate.get(s.id);
        return {
          id: sanitizeId(`${date}_${s.id}`),
          date,
          month: date.slice(0, 7),
          studentId: s.id,
          studentName: s.studentName,
          registrationNo: s.registrationNo,
          classId: s.classId,
          section: s.section,
          status: d.status,
          remarks: d.remarks.slice(0, 240),
          markedBy: currentUser.displayName,
          isLocked: targetLock,
          createdAt: ex?.createdAt || now,
          updatedAt: now,
        };
      });
      await batchUpsertDocuments('student_attendance', items);
      await logAudit({
        action: lockAfter === true ? 'Locked Student Attendance' : lockAfter === false ? 'Unlocked Student Attendance' : 'Saved Student Attendance',
        module: 'Student Attendance',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${selectedClass?.name || classId} ${section || 'All'} on ${date} (${items.length} students)`,
      });
      await onRefresh();
      onNotify('success', `Attendance saved for ${items.length} students.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save attendance.');
    } finally {
      setSaving(false);
    }
  };

  // Monthly Matrix
  const monthlySummary = useMemo(() => {
    return classStudents.map((s) => {
      const recs = studentAttendance.filter((a) => a.studentId === s.id && a.month === month);
      const p = recs.filter((a) => a.status === 'present').length;
      const l = recs.filter((a) => a.status === 'late').length;
      const ab = recs.filter((a) => a.status === 'absent').length;
      const lv = recs.filter((a) => a.status === 'leave').length;
      const total = recs.length;
      const pct = total > 0 ? Math.round(((p + l) / total) * 100) : 0;
      return { student: s, p, l, ab, lv, total, pct };
    });
  }, [classStudents, studentAttendance, month]);

  const exportRows = () =>
    mode === 'daily'
      ? classStudents.map((s) => ({
          Date: date,
          'Reg No': s.registrationNo,
          'Student Name': s.studentName,
          Section: s.section,
          Status: drafts[s.id]?.status || 'present',
          Remarks: drafts[s.id]?.remarks || '',
        }))
      : monthlySummary.map((r) => ({
          Month: month,
          'Reg No': r.student.registrationNo,
          'Student Name': r.student.studentName,
          Present: r.p,
          Late: r.l,
          Absent: r.ab,
          Leave: r.lv,
          'Attendance %': `${r.pct}%`,
        }));

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setMode('daily')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'daily' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            Daily Marking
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
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportRowsToExcel(exportRows(), `student_attendance_${mode === 'daily' ? date : month}.xlsx`)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportRowsToCsv(exportRows(), `student_attendance_${mode === 'daily' ? date : month}.csv`)}
            className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportTableToPdf({
                title: `${settings.schoolName} — Student Attendance`,
                subtitle: `${selectedClass?.name || ''} · ${mode === 'daily' ? date : month}`,
                headers: Object.keys(exportRows()[0] || { Info: '' }),
                rows: exportRows().map((r) => Object.values(r)),
                filename: `student_attendance_${mode === 'daily' ? date : month}.pdf`,
                accentHex: settings.primaryColor,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600" />
            PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">
            {mode === 'daily' ? 'Date' : 'Month'}
          </label>
          {mode === 'daily' ? (
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          ) : (
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          )}
        </div>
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
            {visibleClasses.map((c) => (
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
        {mode === 'daily' && (
          <div className="flex items-end gap-2">
            <button
              type="button"
              disabled={saving || (isLocked && !isAdmin)}
              onClick={() => handleSave()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save'}
            </button>
            {isAdmin && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(!isLocked)}
                title={isLocked ? 'Unlock Register' : 'Lock Register'}
                className="inline-flex items-center justify-center p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
              >
                {isLocked ? <Unlock className="w-4 h-4 text-amber-600" /> : <Lock className="w-4 h-4" />}
              </button>
            )}
          </div>
        )}
      </div>

      {mode === 'daily' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              {classStudents.length} active students {isLocked ? '· Register Locked' : ''}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(['present', 'absent', 'leave', 'late'] as AttendanceStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={isLocked && !isAdmin}
                  onClick={() => markAll(st)}
                  className="px-2.5 py-1 rounded-md bg-white border border-slate-300 text-xs font-medium capitalize hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                >
                  Mark All {st}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Reg No</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classStudents.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      No active students found in this class.
                    </td>
                  </tr>
                ) : (
                  classStudents.map((s) => {
                    const entry = drafts[s.id] || { status: 'present', remarks: '' };
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{s.registrationNo}</td>
                        <td className="py-2.5 px-4">
                          <span className="font-semibold text-slate-900">{s.studentName}</span>
                          <span className="text-xs text-slate-400 ml-2">Sec {s.section}</span>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="inline-flex gap-1">
                            {(['present', 'absent', 'leave', 'late'] as AttendanceStatus[]).map((st) => {
                              const active = entry.status === st;
                              const color =
                                st === 'present'
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : st === 'absent'
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : st === 'leave'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-sky-600 text-white border-sky-600';
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={isLocked && !isAdmin}
                                  onClick={() =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [s.id]: { ...entry, status: st },
                                    }))
                                  }
                                  className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize border cursor-pointer disabled:opacity-60 ${
                                    active ? color : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                  }`}
                                >
                                  {st}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-2.5 px-4">
                          <input
                            type="text"
                            disabled={isLocked && !isAdmin}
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
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-3 px-4">Reg No</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4 text-right">Present</th>
                  <th className="py-3 px-4 text-right">Late</th>
                  <th className="py-3 px-4 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Leave</th>
                  <th className="py-3 px-4 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlySummary.map((r) => (
                  <tr key={r.student.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{r.student.registrationNo}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.student.studentName}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-emerald-700 font-semibold">{r.p}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-sky-700">{r.l}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-rose-600">{r.ab}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-amber-600">{r.lv}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold text-slate-900">{r.pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
