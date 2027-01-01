import React, { useEffect, useMemo, useState } from 'react';
import { Printer, FileDown, Files, Save, Loader2 } from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import {
  computeGrade,
  DEFAULT_GRADES,
  DEFAULT_SCHOOL_LOGO_URL,
  OFFICIAL_SCHOOL_NAME,
  sanitizeId,
} from '../lib/constants';
import { logAudit, upsertDocument } from '../lib/dataService';
import {
  downloadBulkResultCardsPdf,
  downloadSingleResultCardPdf,
  type ResultCardPdfData,
} from '../lib/pdfExport';
import type {
  ClassRecord,
  ErpUser,
  Examination,
  MarkRecord,
  ResultRemark,
  ResultTemplate,
  SchoolSettings,
  StaffRecord,
  StudentAttendance,
  StudentRecord,
} from '../types';

interface ResultCardsViewProps {
  settings: SchoolSettings;
  currentUser: ErpUser;
  classes: ClassRecord[];
  staff: StaffRecord[];
  students: StudentRecord[];
  examinations: Examination[];
  marks: MarkRecord[];
  studentAttendance: StudentAttendance[];
  resultRemarks: ResultRemark[];
  initialExamId?: string;
  initialStudentId?: string;
  restrictedStudentIds?: string[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const ResultCardsView: React.FC<ResultCardsViewProps> = ({
  settings,
  currentUser,
  classes,
  staff,
  students,
  examinations,
  marks,
  studentAttendance,
  resultRemarks,
  initialExamId,
  initialStudentId,
  restrictedStudentIds,
  onRefresh,
  onNotify,
}) => {
  const canEditRemarks = currentUser.role === 'admin' || currentUser.role === 'teacher';

  const [examId, setExamId] = useState(initialExamId || examinations[0]?.id || '');
  const [classId, setClassId] = useState('');
  const [section, setSection] = useState('');
  const [studentId, setStudentId] = useState(initialStudentId || '');
  const [template, setTemplate] = useState<ResultTemplate>(settings.resultTemplate || 'classic');
  const [accentColor, setAccentColor] = useState(settings.primaryColor || '#047857');
  const [remarkDraft, setRemarkDraft] = useState('');
  const [savingRemark, setSavingRemark] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  const visibleStudents = useMemo(() => {
    let base = students.filter((s) => s.status === 'active');
    if (restrictedStudentIds) {
      base = base.filter((s) => restrictedStudentIds.includes(s.id));
    }
    if (classId) base = base.filter((s) => s.classId === classId);
    if (section) base = base.filter((s) => s.section === section);
    return base;
  }, [students, restrictedStudentIds, classId, section]);

  useEffect(() => {
    if (initialStudentId) setStudentId(initialStudentId);
  }, [initialStudentId]);

  useEffect(() => {
    if (initialExamId) setExamId(initialExamId);
  }, [initialExamId]);

  useEffect(() => {
    if (!visibleStudents.some((s) => s.id === studentId)) {
      setStudentId(visibleStudents[0]?.id || '');
    }
  }, [visibleStudents, studentId]);

  const selectedExam = examinations.find((e) => e.id === examId) || examinations[0];
  const selectedStudent =
    visibleStudents.find((s) => s.id === studentId) || visibleStudents[0];
  const selectedClass = classes.find((c) => c.id === selectedStudent?.classId);
  const inCharge = staff.find((s) => s.id === selectedClass?.inChargeStaffId);

  const studentMarks = useMemo(
    () =>
      selectedExam && selectedStudent
        ? marks
            .filter((m) => m.examId === selectedExam.id && m.studentId === selectedStudent.id)
            .sort((a, b) => a.subject.localeCompare(b.subject))
        : [],
    [marks, selectedExam, selectedStudent]
  );

  const studentAtt = useMemo(
    () =>
      selectedStudent
        ? studentAttendance.filter((a) => a.studentId === selectedStudent.id)
        : [],
    [studentAttendance, selectedStudent]
  );

  const existingRemark = useMemo(
    () =>
      selectedExam && selectedStudent
        ? resultRemarks.find(
            (r) => r.examId === selectedExam.id && r.studentId === selectedStudent.id
          )
        : undefined,
    [resultRemarks, selectedExam, selectedStudent]
  );

  useEffect(() => {
    setRemarkDraft(existingRemark?.teacherRemarks || '');
  }, [existingRemark?.id, existingRemark?.teacherRemarks, studentId, examId]);

  // Compute class ranking
  const positionMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!selectedExam) return map;
    const peers = students.filter(
      (s) => s.status === 'active' && s.classId === selectedStudent?.classId
    );
    const ranked = peers
      .map((p) => {
        const pm = marks.filter((m) => m.examId === selectedExam.id && m.studentId === p.id);
        const total = pm.reduce((sum, m) => sum + (m.isAbsent ? 0 : m.obtainedMarks), 0);
        return { id: p.id, total, count: pm.length };
      })
      .filter((r) => r.count > 0)
      .sort((a, b) => b.total - a.total);
    ranked.forEach((r, idx) => {
      const rank = idx + 1;
      const suffix = rank === 1 ? 'st' : rank === 2 ? 'nd' : rank === 3 ? 'rd' : 'th';
      map.set(r.id, `${rank}${suffix} / ${ranked.length}`);
    });
    return map;
  }, [selectedExam, students, selectedStudent?.classId, marks]);

  const totalMax = studentMarks.reduce((s, m) => s + (m.maxMarks || selectedExam?.maxMarks || 100), 0);
  const totalObt = studentMarks.reduce((s, m) => s + (m.isAbsent ? 0 : m.obtainedMarks), 0);
  const anyFail = studentMarks.some(
    (m) => m.isAbsent || m.obtainedMarks < (m.passingMarks || selectedExam?.passingMarks || 40)
  );
  const overallPct = totalMax > 0 ? (totalObt / totalMax) * 100 : 0;
  const overallGrade = computeGrade(overallPct, settings.grades || DEFAULT_GRADES);
  const overallPass =
    !anyFail && overallPct >= (settings.passingPercentage ?? 40) && studentMarks.length > 0;

  const attPresent = studentAtt.filter((a) => a.status === 'present').length;
  const attLate = studentAtt.filter((a) => a.status === 'late').length;
  const attAbsent = studentAtt.filter((a) => a.status === 'absent').length;
  const attLeave = studentAtt.filter((a) => a.status === 'leave').length;
  const attRate =
    studentAtt.length > 0
      ? (((attPresent + attLate) / studentAtt.length) * 100).toFixed(1)
      : '0.0';

  const handleSaveRemark = async () => {
    if (!selectedExam || !selectedStudent || !canEditRemarks) return;
    setSavingRemark(true);
    try {
      const record: ResultRemark = {
        id: sanitizeId(`${selectedExam.id}_${selectedStudent.id}`),
        examId: selectedExam.id,
        studentId: selectedStudent.id,
        teacherRemarks: remarkDraft.trim().slice(0, 500),
        inChargeName: inCharge?.employeeName || '',
        updatedBy: currentUser.displayName,
        updatedAt: new Date().toISOString(),
      };
      await upsertDocument('result_remarks', record);
      await logAudit({
        action: 'Updated Result Remarks',
        module: 'Result Cards',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${selectedStudent.studentName} · ${selectedExam.name}`,
      });
      await onRefresh();
      onNotify('success', 'Teacher remarks saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save remarks.');
    } finally {
      setSavingRemark(false);
    }
  };

  const buildPdfData = (stu: StudentRecord): ResultCardPdfData => {
    const cls = classes.find((c) => c.id === stu.classId);
    const ic = staff.find((s) => s.id === cls?.inChargeStaffId);
    const sm = marks.filter((m) => m.examId === selectedExam!.id && m.studentId === stu.id);
    const sa = studentAttendance.filter((a) => a.studentId === stu.id);
    const rem = resultRemarks.find(
      (r) => r.examId === selectedExam!.id && r.studentId === stu.id
    )?.teacherRemarks;
    return {
      student: stu,
      className: cls?.name || stu.className || 'Class',
      exam: selectedExam!,
      marks: sm,
      attendance: sa,
      teacherRemarks: rem || '',
      inChargeName: ic?.employeeName,
      positionLabel: positionMap.get(stu.id),
    };
  };

  const handleSinglePdf = async () => {
    if (!selectedExam || !selectedStudent) return;
    setPdfBusy(true);
    try {
      await downloadSingleResultCardPdf(
        buildPdfData(selectedStudent),
        settings,
        template,
        accentColor
      );
      onNotify('success', 'A4 Result Card PDF downloaded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleBulkPdf = async () => {
    if (!selectedExam || visibleStudents.length === 0) return;
    setPdfBusy(true);
    try {
      const cards = visibleStudents.slice(0, 60).map(buildPdfData);
      await downloadBulkResultCardsPdf(
        cards,
        settings,
        template,
        accentColor,
        `Bulk_ResultCards_${selectedExam.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`
      );
      onNotify('success', `Generated bulk PDF with ${cards.length} result cards.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Bulk PDF failed.');
    } finally {
      setPdfBusy(false);
    }
  };

  const frameClass =
    template === 'classic'
      ? 'border-4 border-double p-6'
      : template === 'modern'
      ? 'border border-slate-300 overflow-hidden'
      : 'border-2 border-slate-700 p-6';

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Controls Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Examination</label>
            <select
              value={examId}
              onChange={(e) => setExamId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {examinations.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
          {!restrictedStudentIds && (
            <>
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
                  <option value="">All Classes</option>
                  {classes.map((c) => (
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
                  {(classes.find((c) => c.id === classId)?.sections || ['A', 'B', 'C']).map((sec) => (
                    <option key={sec} value={sec}>
                      Section {sec}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Student</label>
            <select
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {visibleStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.studentName} ({s.registrationNo})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['classic', 'modern', 'prestige'] as ResultTemplate[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTemplate(t)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                    template === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
              Accent
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="w-7 h-7 rounded cursor-pointer border border-slate-200"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print A4
            </button>
            <button
              type="button"
              disabled={pdfBusy || !selectedStudent || !selectedExam}
              onClick={handleSinglePdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {pdfBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
              Download PDF
            </button>
            {!restrictedStudentIds && (
              <button
                type="button"
                disabled={pdfBusy || visibleStudents.length === 0 || !selectedExam}
                onClick={handleBulkPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Files className="w-3.5 h-3.5" />
                Bulk PDF ({Math.min(60, visibleStudents.length)})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Editable Teacher Remarks (hidden on print) */}
      {canEditRemarks && selectedStudent && selectedExam && (
        <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Teacher / In-Charge Remarks for {selectedStudent.studentName}
            </label>
            <input
              value={remarkDraft}
              onChange={(e) => setRemarkDraft(e.target.value)}
              placeholder="Write remarks to appear on the result card..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={savingRemark}
            onClick={handleSaveRemark}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {savingRemark ? 'Saving...' : 'Save Remarks'}
          </button>
        </div>
      )}

      {/* A4 Printable Result Card Preview */}
      {!selectedExam || !selectedStudent ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Select an examination and student to preview the A4 Progress Report Card.
        </div>
      ) : (
        <div
          className={`print-sheet mx-auto max-w-[794px] bg-white shadow-lg ${frameClass}`}
          style={template === 'classic' ? { borderColor: accentColor } : undefined}
        >
          {template === 'prestige' && (
            <div className="h-2 -mx-6 -mt-6 mb-4" style={{ backgroundColor: accentColor }} />
          )}

          {/* Header */}
          <div
            className={`flex items-center gap-4 pb-4 ${
              template === 'modern' ? 'p-6 text-white' : 'px-4 py-3 rounded-lg bg-emerald-50/60'
            }`}
            style={template === 'modern' ? { backgroundColor: accentColor } : undefined}
          >
            <div className="w-18 h-18 rounded-xl bg-white p-1 shrink-0 border border-slate-200">
              <MediaImage
                assetId={settings.schoolLogoAssetId || undefined}
                fallbackSrc={DEFAULT_SCHOOL_LOGO_URL}
                alt="School Logo"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex-1 text-center">
              <h2 className="text-lg sm:text-xl font-bold leading-tight">
                {settings.schoolName || OFFICIAL_SCHOOL_NAME}
              </h2>
              <p className={`text-xs mt-1 ${template === 'modern' ? 'text-white/90' : 'text-slate-600'}`}>
                {settings.address}
              </p>
              <p className={`text-[11px] mt-0.5 ${template === 'modern' ? 'text-white/80' : 'text-slate-500'}`}>
                Phone: {settings.phone || '—'} · Email: {settings.email || '—'} · Session: {settings.academicSession}
              </p>
            </div>
          </div>

          <div className={template === 'modern' ? 'p-6 space-y-5' : 'pt-4 space-y-5'}>
            {/* Exam Banner */}
            <div
              className="text-center text-white font-bold text-sm py-2 px-4 tracking-wide uppercase"
              style={{ backgroundColor: accentColor }}
            >
              {selectedExam.name} — Progress Report Card
            </div>

            {/* Student Info + Photo */}
            <div className="flex gap-4 items-stretch">
              <div className="flex-1 grid grid-cols-2 gap-x-4 gap-y-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                <div><span className="font-semibold text-slate-500">Student Name:</span> <strong className="text-slate-900">{selectedStudent.studentName}</strong></div>
                <div><span className="font-semibold text-slate-500">Reg. No:</span> <strong className="font-mono text-slate-900">{selectedStudent.registrationNo}</strong></div>
                <div><span className="font-semibold text-slate-500">Father Name:</span> <span className="text-slate-900">{selectedStudent.fatherName}</span></div>
                <div><span className="font-semibold text-slate-500">Adm. No:</span> <span className="font-mono text-slate-900">{selectedStudent.admissionNo}</span></div>
                <div><span className="font-semibold text-slate-500">Class / Sec:</span> <span className="text-slate-900">{selectedClass?.name || selectedStudent.className} - {selectedStudent.section}</span></div>
                <div><span className="font-semibold text-slate-500">Exam Date:</span> <span className="text-slate-900">{selectedExam.examDate || '—'}</span></div>
                <div><span className="font-semibold text-slate-500">Gender:</span> <span className="text-slate-900">{selectedStudent.gender}</span></div>
                <div><span className="font-semibold text-slate-500">Session:</span> <span className="text-slate-900">{selectedExam.session}</span></div>
              </div>
              <div className="w-24 h-28 rounded-lg border border-slate-300 overflow-hidden bg-slate-50 shrink-0">
                <MediaImage
                  assetId={selectedStudent.photoAssetId}
                  alt={selectedStudent.studentName}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {/* Marks Table */}
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="text-white" style={{ backgroundColor: accentColor }}>
                  <th className="border border-slate-300 py-2 px-2 text-center w-8">#</th>
                  <th className="border border-slate-300 py-2 px-3 text-left">Subject</th>
                  <th className="border border-slate-300 py-2 px-2 text-center">Max</th>
                  <th className="border border-slate-300 py-2 px-2 text-center">Passing</th>
                  <th className="border border-slate-300 py-2 px-2 text-center">Obtained</th>
                  <th className="border border-slate-300 py-2 px-2 text-center">%</th>
                  <th className="border border-slate-300 py-2 px-2 text-center">Grade</th>
                  <th className="border border-slate-300 py-2 px-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {studentMarks.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="border border-slate-300 py-6 text-center text-slate-500">
                      No subject marks entered for this student in {selectedExam.name}.
                    </td>
                  </tr>
                ) : (
                  studentMarks.map((m, idx) => {
                    const max = m.maxMarks || selectedExam.maxMarks;
                    const pass = m.passingMarks || selectedExam.passingMarks;
                    const obt = m.isAbsent ? 0 : m.obtainedMarks;
                    const pct = max > 0 ? (obt / max) * 100 : 0;
                    const gr = computeGrade(pct, settings.grades || DEFAULT_GRADES).grade;
                    const passed = !m.isAbsent && obt >= pass;
                    return (
                      <tr key={m.id}>
                        <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">{idx + 1}</td>
                        <td className="border border-slate-300 py-1.5 px-3 font-medium">{m.subject}</td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">{max}</td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">{pass}</td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums font-semibold">
                          {m.isAbsent ? 'AB' : obt}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">
                          {pct.toFixed(1)}%
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center font-semibold">
                          {m.isAbsent ? 'AB' : gr}
                        </td>
                        <td className={`border border-slate-300 py-1.5 px-2 text-center font-semibold ${passed ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {passed ? 'Pass' : 'Fail'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold">
                  <td colSpan={2} className="border border-slate-300 py-2 px-3">TOTAL</td>
                  <td className="border border-slate-300 py-2 px-2 text-center tabular-nums">{totalMax}</td>
                  <td className="border border-slate-300 py-2 px-2 text-center">—</td>
                  <td className="border border-slate-300 py-2 px-2 text-center tabular-nums">{totalObt}</td>
                  <td className="border border-slate-300 py-2 px-2 text-center tabular-nums">{overallPct.toFixed(1)}%</td>
                  <td className="border border-slate-300 py-2 px-2 text-center">{overallGrade.grade}</td>
                  <td className={`border border-slate-300 py-2 px-2 text-center ${overallPass ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {studentMarks.length ? (overallPass ? 'PASS' : 'FAIL') : 'N/A'}
                  </td>
                </tr>
              </tfoot>
            </table>

            {/* KPI Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <p className="text-[10px] font-semibold text-slate-500 uppercase">Total Marks</p>
                <p className="text-sm font-bold text-slate-900 tabular-nums">{totalObt} / {totalMax}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-500 uppercase">Percentage</p>
                <p className="text-sm font-bold text-slate-900 tabular-nums">{overallPct.toFixed(2)}%</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-500 uppercase">Final Grade</p>
                <p className="text-sm font-bold" style={{ color: accentColor }}>{overallGrade.grade}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-500 uppercase">Result</p>
                <p className={`text-sm font-bold ${overallPass ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {studentMarks.length ? (overallPass ? 'PASS' : 'FAIL') : 'N/A'}
                </p>
              </div>
              {settings.showPosition && (
                <div>
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">Position</p>
                  <p className="text-sm font-bold text-slate-900 tabular-nums">
                    {positionMap.get(selectedStudent.id) || '—'}
                  </p>
                </div>
              )}
            </div>

            {/* Attendance Summary */}
            <div className="text-xs text-slate-700">
              <strong className="uppercase text-slate-900 mr-2">Attendance Summary:</strong>
              Present: <strong className="tabular-nums">{attPresent}</strong> · Late:{' '}
              <strong className="tabular-nums">{attLate}</strong> · Absent:{' '}
              <strong className="tabular-nums">{attAbsent}</strong> · Leave:{' '}
              <strong className="tabular-nums">{attLeave}</strong> · Rate:{' '}
              <strong className="tabular-nums">{attRate}%</strong>
            </div>

            {/* Remarks */}
            <div className="border border-slate-300 rounded-lg p-3 text-xs">
              <p className="font-bold text-slate-900 uppercase mb-1">Teacher / In-Charge Remarks</p>
              <p className="text-slate-700">
                {remarkDraft || overallGrade.remarks || 'Keep up the consistent effort.'}
              </p>
            </div>

            {/* Grading Scale */}
            <div className="text-[10px] text-slate-500">
              <strong className="text-slate-700 mr-2">Grading Scale:</strong>
              {(settings.grades || DEFAULT_GRADES)
                .map((gr) => `${gr.grade}: ${gr.minPercentage}-${gr.maxPercentage}%`)
                .join(' · ')}
            </div>

            {/* Signatures */}
            <div className="grid grid-cols-3 gap-6 pt-10 text-center text-xs text-slate-700">
              <div className="border-t border-slate-400 pt-1.5">
                {inCharge?.employeeName ? `Class In-Charge (${inCharge.employeeName})` : 'Class In-Charge'}
              </div>
              <div className="border-t border-slate-400 pt-1.5">Parent / Guardian</div>
              <div className="relative border-t border-slate-400 pt-1.5">
                {settings.principalSignatureAssetId && (
                  <MediaImage
                    assetId={settings.principalSignatureAssetId}
                    alt="Principal Signature"
                    className="h-9 mx-auto object-contain -mt-11 mb-1"
                  />
                )}
                Principal ({settings.principalName || 'Principal'})
              </div>
            </div>

            <div className="text-[10px] text-slate-400 pt-2">
              Issued on: {new Date().toLocaleDateString('en-GB')}
            </div>
          </div>

          {template === 'prestige' && (
            <div className="h-2 -mx-6 -mb-6 mt-4" style={{ backgroundColor: accentColor }} />
          )}
        </div>
      )}
    </div>
  );
};
