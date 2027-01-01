import React, { useMemo, useRef, useState } from 'react';
import {
  Users,
  UserCheck,
  BookOpen,
  CalendarCheck,
  ClipboardList,
  Bell,
  Image as ImageIcon,
  RotateCcw,
  ArrowRight,
  KeyRound,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { MediaImage } from '../components/MediaImage';
import {
  DEFAULT_CAMPUS_BANNER_URL,
  getTodayIso,
  OFFICIAL_SCHOOL_NAME,
} from '../lib/constants';
import { resetCampusBanner, uploadCampusBanner } from '../lib/dataService';
import type {
  ActiveTab,
  Announcement,
  ClassRecord,
  ErpUser,
  Examination,
  PasswordResetRequest,
  SchoolSettings,
  StaffAttendance,
  StaffRecord,
  StudentAttendance,
  StudentRecord,
} from '../types';

interface AdminDashboardViewProps {
  settings: SchoolSettings;
  currentUser: ErpUser;
  students: StudentRecord[];
  staff: StaffRecord[];
  classes: ClassRecord[];
  studentAttendance: StudentAttendance[];
  staffAttendance: StaffAttendance[];
  examinations: Examination[];
  announcements: Announcement[];
  resetRequests: PasswordResetRequest[];
  onNavigate: (tab: ActiveTab) => void;
  onSettingsUpdated: (settings: SchoolSettings) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  settings,
  currentUser,
  students,
  staff,
  classes,
  studentAttendance,
  staffAttendance,
  examinations,
  announcements,
  resetRequests,
  onNavigate,
  onSettingsUpdated,
  onNotify,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [bannerBusy, setBannerBusy] = useState(false);

  const today = getTodayIso();
  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'active'),
    [students]
  );
  const activeStaff = useMemo(
    () => staff.filter((s) => s.employmentStatus === 'active'),
    [staff]
  );
  const activeClasses = useMemo(
    () => classes.filter((c) => c.isActive),
    [classes]
  );

  const todayStudentAtt = useMemo(
    () => studentAttendance.filter((a) => a.date === today),
    [studentAttendance, today]
  );
  const todayStaffAtt = useMemo(
    () => staffAttendance.filter((a) => a.date === today),
    [staffAttendance, today]
  );

  const stuPresent = todayStudentAtt.filter((a) => a.status === 'present').length;
  const stuLate = todayStudentAtt.filter((a) => a.status === 'late').length;
  const stuAbsent = todayStudentAtt.filter((a) => a.status === 'absent').length;
  const stuLeave = todayStudentAtt.filter((a) => a.status === 'leave').length;
  const stuAttPct =
    todayStudentAtt.length > 0
      ? Math.round(((stuPresent + stuLate) / todayStudentAtt.length) * 100)
      : 0;

  const staffPresent = todayStaffAtt.filter(
    (a) => a.status === 'present' || a.status === 'late'
  ).length;

  const pendingResets = resetRequests.filter((r) => r.status === 'pending').length;

  const enrollmentData = useMemo(() => {
    return activeClasses.map((cls) => ({
      name: cls.name,
      students: activeStudents.filter((s) => s.classId === cls.id).length,
    }));
  }, [activeClasses, activeStudents]);

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBannerBusy(true);
    try {
      const res = await uploadCampusBanner(
        file,
        settings,
        currentUser.displayName,
        currentUser.role
      );
      onSettingsUpdated(res.settings);
      onNotify('success', 'Campus banner updated across all portals.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to upload banner.');
    } finally {
      setBannerBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleResetBanner = async () => {
    setBannerBusy(true);
    try {
      const next = await resetCampusBanner(
        settings,
        currentUser.displayName,
        currentUser.role
      );
      onSettingsUpdated(next);
      onNotify('success', 'Campus banner reset to default campus photograph.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to reset banner.');
    } finally {
      setBannerBusy(false);
    }
  };

  const kpis = [
    {
      label: 'Total Students',
      value: activeStudents.length,
      sub: `${students.length} total records`,
      icon: Users,
      accentBar: 'bg-emerald-700',
      iconStyle: 'bg-emerald-50/70 text-emerald-700 border-emerald-200/70',
      tab: 'students' as ActiveTab,
    },
    {
      label: 'Active Staff',
      value: activeStaff.length,
      sub: `${staff.length} in directory`,
      icon: UserCheck,
      accentBar: 'bg-slate-400',
      iconStyle: 'bg-slate-50 text-slate-600 border-slate-200/80',
      tab: 'staff' as ActiveTab,
    },
    {
      label: 'Active Classes',
      value: activeClasses.length,
      sub: `${activeClasses.reduce((s, c) => s + (c.sections?.length || 0), 0)} sections`,
      icon: BookOpen,
      accentBar: 'bg-slate-400',
      iconStyle: 'bg-slate-50 text-slate-600 border-slate-200/80',
      tab: 'classes' as ActiveTab,
    },
    {
      label: "Today's Attendance",
      value: `${stuAttPct}%`,
      sub: `${todayStudentAtt.length} marked today`,
      icon: CalendarCheck,
      accentBar: 'bg-emerald-700',
      iconStyle: 'bg-emerald-50/70 text-emerald-700 border-emerald-200/70',
      tab: 'attendance' as ActiveTab,
    },
    {
      label: 'Staff Present',
      value: `${staffPresent}/${activeStaff.length}`,
      sub: `${todayStaffAtt.length} marked today`,
      icon: Clock,
      accentBar: 'bg-slate-400',
      iconStyle: 'bg-slate-50 text-slate-600 border-slate-200/80',
      tab: 'staff_attendance' as ActiveTab,
    },
    {
      label: 'Examinations',
      value: examinations.length,
      sub: `${examinations.filter((x) => x.status === 'open').length} open`,
      icon: ClipboardList,
      accentBar: 'bg-slate-400',
      iconStyle: 'bg-slate-50 text-slate-600 border-slate-200/80',
      tab: 'examinations' as ActiveTab,
    },
  ];

  const todayFormatted = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Hero Campus Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[210px] sm:min-h-[235px] flex items-end">
        <MediaImage
          assetId={settings.campusBannerAssetId || undefined}
          fallbackSrc={DEFAULT_CAMPUS_BANNER_URL}
          alt={settings.schoolName || OFFICIAL_SCHOOL_NAME}
          className="absolute inset-0 w-full h-full object-cover object-[center_22%]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-950/48 to-slate-900/20" />

        {/* Banner upload controls */}
        <div className="no-print absolute top-4 right-4 flex items-center gap-2 z-10">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/jpg,image/png"
            onChange={handleBannerUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={bannerBusy}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/90 hover:bg-white text-slate-900 text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
          >
            {bannerBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
            )}
            Update Banner
          </button>
          {settings.campusBannerAssetId && (
            <button
              type="button"
              disabled={bannerBusy}
              onClick={handleResetBanner}
              title="Reset Default Banner"
              className="inline-flex items-center justify-center p-1.5 rounded-lg bg-white/90 hover:bg-white text-slate-700 shadow-sm transition-colors cursor-pointer"
              aria-label="Reset default banner"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="relative z-10 w-full p-5 sm:p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="text-white space-y-1 max-w-3xl">
            <p className="text-xs font-medium text-emerald-300">{todayFormatted}</p>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-balance">
              {settings.schoolName || OFFICIAL_SCHOOL_NAME}
            </h2>
            <p className="text-xs sm:text-sm text-slate-200/90">
              Session {settings.academicSession} · Welcome back, {currentUser.displayName}
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Students
            </button>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="px-3.5 py-2 rounded-lg bg-white/95 hover:bg-white text-slate-900 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Attendance
            </button>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Publish Notice
            </button>
          </div>
        </div>
      </div>

      {/* Pending Password Reset Alert */}
      {pendingResets > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200">
          <div className="flex items-center gap-3">
            <KeyRound className="w-5 h-5 text-amber-600 shrink-0" />
            <p className="text-sm font-medium text-amber-900">
              {pendingResets} pending password reset {pendingResets === 1 ? 'request requires' : 'requests require'} administrator review.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('users')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 hover:text-amber-950 cursor-pointer shrink-0"
          >
            Review in User Accounts
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 6 Interactive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onNavigate(kpi.tab)}
              className="group relative overflow-hidden text-left bg-white border border-slate-200 hover:border-emerald-300/90 hover:bg-slate-50/40 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_4px_12px_rgba(15,23,42,0.06)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/30 transition-all duration-150 cursor-pointer flex flex-col justify-between gap-3"
            >
              <span
                aria-hidden="true"
                className={`absolute inset-x-0 top-0 h-[2px] ${kpi.accentBar} opacity-75 group-hover:opacity-100 group-hover:bg-emerald-700 transition-colors`}
              />
              <div className="flex items-start justify-between gap-2 w-full">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 leading-snug">
                  {kpi.label}
                </span>
                <div
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${kpi.iconStyle} group-hover:border-emerald-200 group-hover:bg-emerald-50 group-hover:text-emerald-700`}
                >
                  <Icon className="w-4 h-4 stroke-[1.75]" />
                </div>
              </div>
              <div className="w-full">
                <p className="text-[26px] font-bold tracking-tight text-slate-900 tabular-nums leading-none">
                  {kpi.value}
                </p>
                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-slate-500 truncate">
                    {kpi.sub}
                  </span>
                  <ArrowRight className="w-3 h-3 text-emerald-700 shrink-0 opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Analytics + Attendance Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Active Enrollment by Class
              </h3>
              <p className="text-xs text-slate-500">Live active student counts across classes</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              Manage
            </button>
          </div>

          {enrollmentData.length === 0 ? (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center gap-2 border border-dashed border-slate-200 rounded-xl p-6">
              <BookOpen className="w-8 h-8 text-slate-300" />
              <p className="text-sm font-medium text-slate-700">No active classes yet</p>
              <p className="text-xs text-slate-500 max-w-xs">
                Create classes and enroll students to visualize class-wise enrollment here.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('classes')}
                className="mt-2 px-3.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
              >
                Add First Class
              </button>
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={enrollmentData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                  <defs>
                    <linearGradient id="enrollGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#059669" />
                      <stop offset="100%" stopColor="#0284c7" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#475569', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f1f5f9' }}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="students" name="Students" fill="url(#enrollGrad)" radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Today's Attendance Snapshot */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Today&apos;s Attendance Snapshot
                </h3>
                <p className="text-xs text-slate-500">{today}</p>
              </div>
              <span className="text-lg font-bold text-emerald-700 tabular-nums">{stuAttPct}%</span>
            </div>

            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden mb-5">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all"
                style={{ width: `${Math.min(100, stuAttPct)}%` }}
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <div className="flex items-center gap-2.5 text-sm text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Present / Late</span>
                </div>
                <span className="text-sm font-semibold text-slate-900 tabular-nums">
                  {stuPresent + stuLate}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <div className="flex items-center gap-2.5 text-sm text-slate-700">
                  <XCircle className="w-4 h-4 text-rose-500" />
                  <span>Absent</span>
                </div>
                <span className="text-sm font-semibold text-slate-900 tabular-nums">{stuAbsent}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <div className="flex items-center gap-2.5 text-sm text-slate-700">
                  <Clock className="w-4 h-4 text-amber-500" />
                  <span>Leave</span>
                </div>
                <span className="text-sm font-semibold text-slate-900 tabular-nums">{stuLeave}</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <div className="flex items-center gap-2.5 text-sm text-slate-700">
                  <UserCheck className="w-4 h-4 text-sky-600" />
                  <span>Staff Present</span>
                </div>
                <span className="text-sm font-semibold text-slate-900 tabular-nums">
                  {staffPresent} / {activeStaff.length}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Mark Student Attendance
            </button>
            <button
              type="button"
              onClick={() => onNavigate('staff_attendance')}
              className="py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
            >
              Mark Staff Attendance
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Split Cards: Examinations & Recent Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">Examinations</h3>
            <button
              type="button"
              onClick={() => onNavigate('examinations')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              View All
            </button>
          </div>
          {examinations.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No examinations scheduled yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {examinations.slice(0, 5).map((ex) => (
                <div key={ex.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{ex.name}</p>
                    <p className="text-xs text-slate-500">
                      {ex.type} · {ex.examDate || ex.session} · {ex.subjects.length} subjects
                    </p>
                  </div>
                  <span className="text-xs font-semibold capitalize text-emerald-700 shrink-0">
                    {ex.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">Recent Announcements</h3>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              View All
            </button>
          </div>
          {announcements.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
              <Bell className="w-6 h-6 text-slate-300" />
              <span>No announcements published yet.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {announcements.slice(0, 5).map((ann) => (
                <div key={ann.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {ann.isPinned ? 'Pinned · ' : ''}
                      {ann.title}
                    </p>
                    <span className="text-[11px] text-slate-500 shrink-0">
                      {ann.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{ann.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
