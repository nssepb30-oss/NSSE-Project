import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  TrendingUp,
  Award,
  NotebookPen,
  FileDown,
  Bell,
} from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import {
  computeGrade,
  DEFAULT_CAMPUS_BANNER_URL,
  DEFAULT_GRADES,
  getCurrentMonthIso,
  getTodayIso,
  OFFICIAL_SCHOOL_NAME,
} from '../lib/constants';
import type {
  ActiveTab,
  Announcement,
  ClassRecord,
  DiaryEntry,
  Examination,
  MarkRecord,
  ResultRemark,
  SchoolSettings,
  StudentAttendance,
  StudentRecord,
} from '../types';

interface ParentPortalViewProps {
  settings: SchoolSettings;
  linkedStudents: StudentRecord[];
  classes: ClassRecord[];
  studentAttendance: StudentAttendance[];
  examinations: Examination[];
  marks: MarkRecord[];
  resultRemarks: ResultRemark[];
  announcements: Announcement[];
  diaryEntries: DiaryEntry[];
  onOpenResultCard: (studentId: string, examId?: string) => void;
  onNavigate: (tab: ActiveTab) => void;
}

export const ParentPortalView: React.FC<ParentPortalViewProps> = ({
  settings,
  linkedStudents,
  classes,
  studentAttendance,
  examinations,
  marks,
  resultRemarks,
  announcements,
  diaryEntries,
  onOpenResultCard,
  onNavigate,
}) => {
  const [selectedChildId, setSelectedChildId] = useState<string>(
    linkedStudents[0]?.id || ''
  );

  const activeChild =
    linkedStudents.find((s) => s.id === selectedChildId) || linkedStudents[0];

  const today = getTodayIso();
  const thisMonth = getCurrentMonthIso();

  const childClassName = useMemo(() => {
    if (!activeChild) return '';
    return (
      classes.find((c) => c.id === activeChild.classId)?.name ||
      activeChild.className ||
      'Class'
    );
  }, [activeChild, classes]);

  const childAtt = useMemo(
    () => (activeChild ? studentAttendance.filter((a) => a.studentId === activeChild.id) : []),
    [activeChild, studentAttendance]
  );

  const todayStatus = childAtt.find((a) => a.date === today)?.status || 'Not Marked';
  const monthAtt = childAtt.filter((a) => a.month === thisMonth);
  const mPresent = monthAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
  const mAbsent = monthAtt.filter((a) => a.status === 'absent').length;
  const mLeave = monthAtt.filter((a) => a.status === 'leave').length;
  const monthPct = monthAtt.length > 0 ? Math.round((mPresent / monthAtt.length) * 100) : 0;

  const childExams = useMemo(() => {
    if (!activeChild) return [];
    return examinations
      .map((exam) => {
        const examMarks = marks.filter(
          (m) => m.examId === exam.id && m.studentId === activeChild.id
        );
        if (examMarks.length === 0) return null;
        const max = examMarks.reduce((s, m) => s + (m.maxMarks || exam.maxMarks), 0);
        const obt = examMarks.reduce((s, m) => s + (m.isAbsent ? 0 : m.obtainedMarks), 0);
        const pct = max > 0 ? (obt / max) * 100 : 0;
        const grade = computeGrade(pct, settings.grades || DEFAULT_GRADES).grade;
        const remark = resultRemarks.find(
          (r) => r.examId === exam.id && r.studentId === activeChild.id
        )?.teacherRemarks;
        return { exam, obt, max, pct, grade, remark };
      })
      .filter(Boolean) as Array<{
      exam: Examination;
      obt: number;
      max: number;
      pct: number;
      grade: string;
      remark?: string;
    }>;
  }, [activeChild, examinations, marks, resultRemarks, settings.grades]);

  const latestExam = childExams[0];

  const childDiary = useMemo(() => {
    if (!activeChild) return [];
    return diaryEntries
      .filter(
        (d) =>
          d.classId === activeChild.classId &&
          (!d.section || d.section.toLowerCase() === activeChild.section.toLowerCase())
      )
      .slice(0, 6);
  }, [activeChild, diaryEntries]);

  const visibleNotices = useMemo(
    () =>
      announcements.filter(
        (a) =>
          a.audience === 'all' ||
          a.audience === 'parents' ||
          (a.audience === 'class' && activeChild && a.targetClassId === activeChild.classId)
      ),
    [announcements, activeChild]
  );

  if (!activeChild) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">No Student Linked Yet</h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Please contact the school office so the Administrator can link your child&apos;s student profile to this parent account.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Multi-Child Switcher */}
      {linkedStudents.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 mr-1">Viewing Child:</span>
          {linkedStudents.map((child) => (
            <button
              key={child.id}
              type="button"
              onClick={() => setSelectedChildId(child.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                child.id === activeChild.id
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-emerald-300'
              }`}
            >
              {child.studentName}
            </button>
          ))}
        </div>
      )}

      {/* Child Profile Hero */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[190px] flex items-end">
        <MediaImage
          assetId={settings.campusBannerAssetId || undefined}
          fallbackSrc={DEFAULT_CAMPUS_BANNER_URL}
          alt={settings.schoolName || OFFICIAL_SCHOOL_NAME}
          className="absolute inset-0 w-full h-full object-cover object-[center_22%]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-900/20" />
        <div className="relative z-10 w-full p-5 sm:p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex items-center gap-4 text-white">
            <div className="w-16 h-20 rounded-xl bg-white p-0.5 overflow-hidden shrink-0 border border-white/40">
              <MediaImage
                assetId={activeChild.photoAssetId}
                alt={activeChild.studentName}
                className="w-full h-full object-cover rounded-[10px]"
              />
            </div>
            <div>
              <p className="text-xs font-medium text-emerald-300">
                {settings.schoolName || OFFICIAL_SCHOOL_NAME}
              </p>
              <h2 className="text-xl sm:text-2xl font-bold">{activeChild.studentName}</h2>
              <p className="text-xs text-slate-200/90 mt-0.5">
                {childClassName} - {activeChild.section} · D/O {activeChild.fatherName}
              </p>
              <p className="text-xs font-mono text-emerald-200/90 mt-0.5">
                Reg: {activeChild.registrationNo} · Adm: {activeChild.admissionNo}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenResultCard(activeChild.id, latestExam?.exam.id)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <FileDown className="w-4 h-4" />
            Download Result Card
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="kpi-card bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Today&apos;s Attendance</span>
            <div className="kpi-icon w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <CalendarCheck className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl font-bold text-slate-900 capitalize mt-2">{todayStatus}</p>
          <p className="text-xs text-slate-500">{today}</p>
        </div>

        <div className="kpi-card bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">This Month</span>
            <div className="kpi-icon w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">{monthPct}%</p>
          <p className="text-xs text-slate-500 tabular-nums">
            P: {mPresent} / A: {mAbsent} / L: {mLeave}
          </p>
        </div>

        <div className="kpi-card bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Latest Result</span>
            <div className="kpi-icon w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
            {latestExam ? `${latestExam.pct.toFixed(1)}%` : '—'}
          </p>
          <p className="text-xs text-slate-500">
            {latestExam ? `Grade ${latestExam.grade} · ${latestExam.exam.name}` : 'No published marks yet'}
          </p>
        </div>

        <div className="kpi-card bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Recent Homework</span>
            <div className="kpi-icon w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <NotebookPen className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
            {childDiary.length}
          </p>
          <p className="text-xs text-slate-500">Recent diary entries</p>
        </div>
      </div>

      {/* Results, Notices, Diary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">Examination Results</h3>
            <button
              type="button"
              onClick={() => onNavigate('result_cards')}
              className="text-xs font-semibold text-emerald-700 cursor-pointer"
            >
              Result Cards
            </button>
          </div>
          {childExams.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No results published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {childExams.map((item) => (
                <div key={item.exam.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{item.exam.name}</p>
                    <button
                      type="button"
                      onClick={() => onOpenResultCard(activeChild.id, item.exam.id)}
                      className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer shrink-0"
                    >
                      Result Card
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {item.obt}/{item.max} ({item.pct.toFixed(1)}%) · Grade {item.grade}
                  </p>
                  {item.remark && (
                    <p className="text-xs text-slate-500 italic">&quot;{item.remark}&quot;</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">School Notices</h3>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="text-xs font-semibold text-emerald-700 cursor-pointer"
            >
              View All
            </button>
          </div>
          {visibleNotices.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
              <Bell className="w-6 h-6 text-slate-300" />
              <span>No school notices yet.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleNotices.slice(0, 5).map((ann) => (
                <div key={ann.id} className="py-2.5">
                  <p className="text-sm font-semibold text-slate-900 truncate">{ann.title}</p>
                  <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{ann.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">Latest Homework</h3>
            <button
              type="button"
              onClick={() => onNavigate('diary')}
              className="text-xs font-semibold text-emerald-700 cursor-pointer"
            >
              Full Diary
            </button>
          </div>
          {childDiary.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No homework posted yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {childDiary.map((d) => (
                <div key={d.id} className="py-2.5">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {d.subject} · {d.title}
                  </p>
                  <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                    {d.homeworkDetails || d.classworkDetails || d.date}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
