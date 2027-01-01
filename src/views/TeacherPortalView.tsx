import React, { useMemo } from 'react';
import {
  BookOpen,
  ClipboardList,
  CalendarClock,
  GraduationCap,
  Bell,
  NotebookPen,
} from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import { DEFAULT_CAMPUS_BANNER_URL, OFFICIAL_SCHOOL_NAME } from '../lib/constants';
import type {
  ActiveTab,
  Announcement,
  ClassRecord,
  DiaryEntry,
  ErpUser,
  Examination,
  SchoolSettings,
  StaffRecord,
  StudentRecord,
  TimetableSlot,
} from '../types';

interface TeacherPortalViewProps {
  settings: SchoolSettings;
  currentUser: ErpUser;
  staffProfile?: StaffRecord;
  classes: ClassRecord[];
  students: StudentRecord[];
  examinations: Examination[];
  timetables: TimetableSlot[];
  announcements: Announcement[];
  diaryEntries: DiaryEntry[];
  onNavigate: (tab: ActiveTab) => void;
}

export const TeacherPortalView: React.FC<TeacherPortalViewProps> = ({
  settings,
  currentUser,
  staffProfile,
  classes,
  students,
  examinations,
  timetables,
  announcements,
  diaryEntries,
  onNavigate,
}) => {
  const assignedClassIds = useMemo(
    () => staffProfile?.assignedClassIds || [],
    [staffProfile]
  );

  const assignedClasses = useMemo(
    () => classes.filter((c) => assignedClassIds.includes(c.id)),
    [classes, assignedClassIds]
  );

  const assignedStudentsCount = useMemo(
    () =>
      students.filter((s) => s.status === 'active' && assignedClassIds.includes(s.classId))
        .length,
    [students, assignedClassIds]
  );

  const openExamsCount = examinations.filter((e) => e.status === 'open').length;

  const weekdayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const todaysSlots = useMemo(
    () =>
      timetables
        .filter(
          (t) =>
            t.dayOfWeek === weekdayName &&
            (!staffProfile || t.staffId === staffProfile.id)
        )
        .sort((a, b) => a.periodNumber - b.periodNumber),
    [timetables, weekdayName, staffProfile]
  );

  const visibleNotices = useMemo(
    () =>
      announcements.filter(
        (a) => a.audience === 'all' || a.audience === 'teachers' || a.audience === 'class'
      ),
    [announcements]
  );

  const myRecentDiary = useMemo(
    () =>
      diaryEntries
        .filter(
          (d) =>
            (staffProfile && d.teacherId === staffProfile.id) ||
            assignedClassIds.includes(d.classId)
        )
        .slice(0, 5),
    [diaryEntries, staffProfile, assignedClassIds]
  );

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Faculty Profile Hero */}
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
            <div className="w-16 h-16 rounded-2xl bg-white/95 p-0.5 overflow-hidden shrink-0 border border-white/40">
              <MediaImage
                assetId={staffProfile?.photoAssetId}
                alt={staffProfile?.employeeName || currentUser.displayName}
                className="w-full h-full object-cover rounded-[14px]"
              />
            </div>
            <div>
              <p className="text-xs font-medium text-emerald-300">
                {settings.schoolName || OFFICIAL_SCHOOL_NAME}
              </p>
              <h2 className="text-xl sm:text-2xl font-bold">
                {staffProfile?.employeeName || currentUser.displayName}
              </h2>
              <p className="text-xs text-slate-200/90 mt-0.5">
                {staffProfile?.designation || 'Faculty Member'} · ID:{' '}
                {staffProfile?.staffIdCode || currentUser.username} ·{' '}
                {assignedClasses.map((c) => c.name).join(', ') || 'No classes assigned yet'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Mark Attendance
            </button>
            <button
              type="button"
              onClick={() => onNavigate('diary')}
              className="px-3.5 py-2 rounded-lg bg-white/95 hover:bg-white text-slate-900 text-xs font-semibold cursor-pointer"
            >
              Publish Homework
            </button>
          </div>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="kpi-card bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Assigned Classes</span>
            <div className="kpi-icon w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
            {assignedClasses.length}
          </p>
          <p className="text-xs text-slate-500">{assignedStudentsCount} active students</p>
        </div>

        <div className="kpi-card bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Open Exams</span>
            <div className="kpi-icon w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <ClipboardList className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">{openExamsCount}</p>
          <p className="text-xs text-slate-500">Ready for marks entry</p>
        </div>

        <div className="kpi-card bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Today&apos;s Periods</span>
            <div className="kpi-icon w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
              <CalendarClock className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
            {todaysSlots.length}
          </p>
          <p className="text-xs text-slate-500">{weekdayName}</p>
        </div>

        <div className="kpi-card bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Assigned Subjects</span>
            <div className="kpi-icon w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
            {staffProfile?.assignedSubjects?.length || 0}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {staffProfile?.assignedSubjects?.join(', ') || 'All assigned'}
          </p>
        </div>
      </div>

      {/* Timetable, Announcements, Recent Diary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">Today&apos;s Timetable</h3>
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className="text-xs font-semibold text-emerald-700 cursor-pointer"
            >
              Full Week
            </button>
          </div>
          {todaysSlots.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No periods scheduled for {weekdayName}.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {todaysSlots.map((slot) => (
                <div key={slot.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      P{slot.periodNumber} · {slot.subject}
                    </p>
                    <p className="text-xs text-slate-500">
                      {slot.className || 'Class'} {slot.section ? `- ${slot.section}` : ''} ·{' '}
                      {slot.room || 'Room TBA'}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-500">
                    {slot.startTime || ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">School Announcements</h3>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="text-xs font-semibold text-emerald-700 cursor-pointer"
            >
              All
            </button>
          </div>
          {visibleNotices.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
              <Bell className="w-6 h-6 text-slate-300" />
              <span>No announcements yet.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleNotices.slice(0, 5).map((ann) => (
                <div key={ann.id} className="py-2.5">
                  <p className="text-sm font-semibold text-slate-900 truncate">{ann.title}</p>
                  <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">{ann.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">My Recent Homework</h3>
            <button
              type="button"
              onClick={() => onNavigate('diary')}
              className="text-xs font-semibold text-emerald-700 cursor-pointer"
            >
              Open Diary
            </button>
          </div>
          {myRecentDiary.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
              <NotebookPen className="w-6 h-6 text-slate-300" />
              <span>No diary entries published yet.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {myRecentDiary.map((d) => (
                <div key={d.id} className="py-2.5">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {d.subject} · {d.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    {d.className || ''} {d.section ? `- ${d.section}` : ''} · {d.date}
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
