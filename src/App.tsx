import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  CalendarCheck,
  UserCheck,
  Clock,
  ClipboardList,
  Award,
  NotebookPen,
  Bell,
  CalendarClock,
  Shield,
  Settings,
  LogOut,
  Menu,
  X,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  DEFAULT_SCHOOL_LOGO_URL,
  DEFAULT_SETTINGS,
  normalizeSchoolName,
  OFFICIAL_SCHOOL_NAME,
} from './lib/constants';
import {
  ensureInitialSetup,
  fetchCollection,
  loadAllErpData,
  logAudit,
  upsertDocument,
  type ErpDataSnapshot,
} from './lib/dataService';
import { setSessionToken, verifyPasswordOnServer } from './lib/authApi';
import { MediaImage } from './components/MediaImage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { LoginView } from './components/LoginView';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { AdminDashboardView } from './views/AdminDashboardView';
import { TeacherPortalView } from './views/TeacherPortalView';
import { ParentPortalView } from './views/ParentPortalView';
import { StudentsView } from './views/StudentsView';
import { ClassesView } from './views/ClassesView';
import { StaffView } from './views/StaffView';
import { AttendanceView } from './views/AttendanceView';
import { StaffAttendanceView } from './views/StaffAttendanceView';
import { ExaminationsView } from './views/ExaminationsView';
import { ResultCardsView } from './views/ResultCardsView';
import { DiaryView } from './views/DiaryView';
import { AnnouncementsView } from './views/AnnouncementsView';
import { TimetableView } from './views/TimetableView';
import { UsersView } from './views/UsersView';
import { SettingsView } from './views/SettingsView';
import type { ActiveTab, ErpUser, SchoolSettings, UserRole } from './types';

interface NavItem {
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'teacher', 'parent'] },
  { id: 'students', label: 'Students', icon: Users, roles: ['admin', 'teacher'] },
  { id: 'classes', label: 'Classes & Subjects', icon: BookOpen, roles: ['admin'] },
  { id: 'attendance', label: 'Student Attendance', icon: CalendarCheck, roles: ['admin', 'teacher'] },
  { id: 'staff', label: 'Staff Directory', icon: UserCheck, roles: ['admin'] },
  { id: 'staff_attendance', label: 'Staff Attendance', icon: Clock, roles: ['admin', 'teacher'] },
  { id: 'examinations', label: 'Examinations & Marks', icon: ClipboardList, roles: ['admin', 'teacher'] },
  { id: 'result_cards', label: 'Result Cards', icon: Award, roles: ['admin', 'teacher', 'parent'] },
  { id: 'diary', label: 'Student Diary', icon: NotebookPen, roles: ['admin', 'teacher', 'parent'] },
  { id: 'announcements', label: 'Announcements', icon: Bell, roles: ['admin', 'teacher', 'parent'] },
  { id: 'timetable', label: 'Timetable', icon: CalendarClock, roles: ['admin', 'teacher'] },
  { id: 'users', label: 'User Accounts', icon: Shield, roles: ['admin'] },
  { id: 'settings', label: 'Settings & Backup', icon: Settings, roles: ['admin'] },
];

const EMPTY_DATA: ErpDataSnapshot = {
  settings: DEFAULT_SETTINGS,
  classes: [],
  subjects: [],
  staff: [],
  students: [],
  studentAttendance: [],
  staffAttendance: [],
  examinations: [],
  marks: [],
  resultRemarks: [],
  diaryEntries: [],
  announcements: [],
  timetables: [],
  users: [],
  resetRequests: [],
  auditLogs: [],
};

function ErpAppContent() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<ErpUser | null>(null);

  const [data, setData] = useState<ErpDataSnapshot>(EMPTY_DATA);
  const [dataLoading, setDataLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [resultFocusExamId, setResultFocusExamId] = useState<string | undefined>(undefined);
  const [resultFocusStudentId, setResultFocusStudentId] = useState<string | undefined>(undefined);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Keep document.title synced with official school name
  useEffect(() => {
    const name = normalizeSchoolName(data.settings.schoolName);
    document.title = `${name} — School Management ERP`;
  }, [data.settings.schoolName]);

  // Startup connection validation
  useEffect(() => {
    testConnection().catch(() => {});
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthLoading(false);
      if (user) {
        try {
          const settings = await ensureInitialSetup();
          setData((prev) => ({ ...prev, settings }));
        } catch (err) {
          console.warn('Bootstrap notice:', err);
        }
      } else {
        setCurrentUser(null);
        setSessionToken(null);
      }
    });
    return () => unsub();
  }, []);

  const refreshData = useCallback(async () => {
    if (!auth.currentUser) return;
    setDataLoading(true);
    try {
      const snapshot = await loadAllErpData();
      setData(snapshot);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load school data.');
    } finally {
      setDataLoading(false);
    }
  }, [notify]);

  const handleGoogleSignIn = async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    if (cred.user) {
      const settings = await ensureInitialSetup();
      setData((prev) => ({ ...prev, settings }));
      notify('success', `Connected workspace as ${cred.user.email}`);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOut(auth);
    setCurrentUser(null);
    setSessionToken(null);
    setActiveTab('dashboard');
    notify('info', 'Signed out of Google workspace.');
  };

  const handlePortalLogin = async (params: {
    role: UserRole;
    username: string;
    password: string;
  }) => {
    if (!auth.currentUser) {
      throw new Error('Please connect your Google workspace first.');
    }
    const users = await fetchCollection<ErpUser>('erp_users', 500);
    const matched = users.find(
      (u) =>
        u.role === params.role &&
        u.username.toLowerCase() === params.username.toLowerCase()
    );
    if (!matched) {
      throw new Error('Invalid username or password for the selected portal.');
    }
    if (!matched.isActive) {
      throw new Error('This account has been deactivated. Contact the School Administrator.');
    }
    const verification = await verifyPasswordOnServer({
      password: params.password,
      hash: matched.passwordHash,
      salt: matched.passwordSalt,
      userId: matched.id,
      username: matched.username,
      displayName: matched.displayName,
      role: matched.role,
    });
    if (!verification.valid) {
      throw new Error('Invalid username or password.');
    }
    if (verification.token) {
      setSessionToken(verification.token);
    }

    // Store firebaseUid mapping if empty
    if (!matched.firebaseUid) {
      const updatedUser = {
        ...matched,
        firebaseUid: auth.currentUser.uid,
        updatedAt: new Date().toISOString(),
      };
      await upsertDocument('erp_users', updatedUser).catch(() => {});
      setCurrentUser(updatedUser);
    } else {
      setCurrentUser(matched);
    }

    await logAudit({
      action: 'Portal Login',
      module: 'Auth',
      severity: 'info',
      actorName: matched.displayName,
      actorRole: matched.role,
      details: `Signed into ${matched.role} portal as "${matched.username}".`,
    });

    setActiveTab('dashboard');
    await refreshData();
  };

  const handlePortalLogout = () => {
    setCurrentUser(null);
    setSessionToken(null);
    setActiveTab('dashboard');
    notify('info', 'Signed out of portal.');
  };

  const handleSettingsUpdated = (nextSettings: SchoolSettings) => {
    setData((prev) => ({ ...prev, settings: nextSettings }));
  };

  const teacherProfile = useMemo(
    () =>
      currentUser?.role === 'teacher'
        ? data.staff.find(
            (s) => s.id === currentUser.linkedEntityId || s.userAccountId === currentUser.id
          )
        : undefined,
    [currentUser, data.staff]
  );

  const linkedStudents = useMemo(() => {
    if (currentUser?.role !== 'parent') return [];
    const ids = currentUser.linkedStudentIds || [];
    return data.students.filter((s) => ids.includes(s.id));
  }, [currentUser, data.students]);

  const navItems = useMemo(
    () => (currentUser ? NAV_ITEMS.filter((item) => item.roles.includes(currentUser.role)) : []),
    [currentUser]
  );

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab);
  const schoolName = normalizeSchoolName(data.settings.schoolName || OFFICIAL_SCHOOL_NAME);

  const openResultCard = (studentId?: string, examId?: string) => {
    if (studentId) setResultFocusStudentId(studentId);
    if (examId) setResultFocusExamId(examId);
    setActiveTab('result_cards');
  };

  if (!currentUser) {
    return (
      <>
        <LoginView
          firebaseUser={firebaseUser}
          authLoading={authLoading}
          settings={data.settings}
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleSignOut={handleGoogleSignOut}
          onPortalLogin={handlePortalLogin}
          onNotify={notify}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Forced Password Change Modal for Default Admin */}
      {currentUser.mustChangePassword && (
        <ForcePasswordChangeModal
          user={currentUser}
          onUpdated={(updated) => {
            setCurrentUser(updated);
            refreshData();
            notify('success', 'Administrator password updated successfully.');
          }}
        />
      )}

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen w-[272px] shrink-0 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Sidebar Branding */}
        <div className="p-4 border-b border-slate-100 flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 p-1 shrink-0">
            <MediaImage
              assetId={data.settings.schoolLogoAssetId || undefined}
              fallbackSrc={DEFAULT_SCHOOL_LOGO_URL}
              alt="School Crest"
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold text-slate-900 leading-snug">
              {schoolName}
            </p>
            <p className="text-[11px] font-medium text-emerald-700 capitalize mt-0.5">
              {currentUser.role} Portal · {data.settings.academicSession}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-50 text-emerald-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-700' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Signed-in User Footer */}
        <div className="p-3 border-t border-slate-100 space-y-2">
          <div className="px-2.5 py-2 rounded-xl bg-slate-50">
            <p className="text-xs font-bold text-slate-900 truncate">{currentUser.displayName}</p>
            <p className="text-[11px] text-slate-500 truncate">
              {currentUser.username} · {firebaseUser?.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handlePortalLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Header */}
        <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-700 leading-snug">
                {schoolName}
              </p>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                {activeNavMeta?.label || 'Dashboard'}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={refreshData}
            disabled={dataLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            title="Sync latest data from Cloud Firestore"
          >
            {dataLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && currentUser.role === 'admin' && (
            <AdminDashboardView
              settings={data.settings}
              currentUser={currentUser}
              students={data.students}
              staff={data.staff}
              classes={data.classes}
              studentAttendance={data.studentAttendance}
              staffAttendance={data.staffAttendance}
              examinations={data.examinations}
              announcements={data.announcements}
              resetRequests={data.resetRequests}
              onNavigate={setActiveTab}
              onSettingsUpdated={handleSettingsUpdated}
              onNotify={notify}
            />
          )}

          {activeTab === 'dashboard' && currentUser.role === 'teacher' && (
            <TeacherPortalView
              settings={data.settings}
              currentUser={currentUser}
              staffProfile={teacherProfile}
              classes={data.classes}
              students={data.students}
              examinations={data.examinations}
              timetables={data.timetables}
              announcements={data.announcements}
              diaryEntries={data.diaryEntries}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'dashboard' && currentUser.role === 'parent' && (
            <ParentPortalView
              settings={data.settings}
              linkedStudents={linkedStudents}
              classes={data.classes}
              studentAttendance={data.studentAttendance}
              examinations={data.examinations}
              marks={data.marks}
              resultRemarks={data.resultRemarks}
              announcements={data.announcements}
              diaryEntries={data.diaryEntries}
              onOpenResultCard={openResultCard}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'students' && (
            <StudentsView
              settings={data.settings}
              currentUser={currentUser}
              students={data.students}
              classes={data.classes}
              studentAttendance={data.studentAttendance}
              examinations={data.examinations}
              marks={data.marks}
              diaryEntries={data.diaryEntries}
              allowedClassIds={
                currentUser.role === 'teacher' ? teacherProfile?.assignedClassIds : undefined
              }
              onRefresh={refreshData}
              onOpenResultCard={(studentId) => openResultCard(studentId)}
              onNotify={notify}
            />
          )}

          {activeTab === 'classes' && currentUser.role === 'admin' && (
            <ClassesView
              currentUser={currentUser}
              classes={data.classes}
              subjects={data.subjects}
              staff={data.staff}
              onRefresh={refreshData}
              onNotify={notify}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceView
              settings={data.settings}
              currentUser={currentUser}
              classes={data.classes}
              students={data.students}
              studentAttendance={data.studentAttendance}
              allowedClassIds={
                currentUser.role === 'teacher' ? teacherProfile?.assignedClassIds : undefined
              }
              onRefresh={refreshData}
              onNotify={notify}
            />
          )}

          {activeTab === 'staff' && currentUser.role === 'admin' && (
            <StaffView
              currentUser={currentUser}
              staff={data.staff}
              classes={data.classes}
              subjects={data.subjects}
              users={data.users}
              onRefresh={refreshData}
              onNotify={notify}
            />
          )}

          {activeTab === 'staff_attendance' && (
            <StaffAttendanceView
              currentUser={currentUser}
              staff={data.staff}
              staffAttendance={data.staffAttendance}
              onRefresh={refreshData}
              onNotify={notify}
            />
          )}

          {activeTab === 'examinations' && (
            <ExaminationsView
              settings={data.settings}
              currentUser={currentUser}
              classes={data.classes}
              subjects={data.subjects}
              students={data.students}
              examinations={data.examinations}
              marks={data.marks}
              allowedClassIds={
                currentUser.role === 'teacher' ? teacherProfile?.assignedClassIds : undefined
              }
              allowedSubjects={
                currentUser.role === 'teacher' ? teacherProfile?.assignedSubjects : undefined
              }
              onRefresh={refreshData}
              onOpenResultCards={(examId) => openResultCard(undefined, examId)}
              onNotify={notify}
            />
          )}

          {activeTab === 'result_cards' && (
            <ResultCardsView
              settings={data.settings}
              currentUser={currentUser}
              classes={data.classes}
              staff={data.staff}
              students={data.students}
              examinations={data.examinations}
              marks={data.marks}
              studentAttendance={data.studentAttendance}
              resultRemarks={data.resultRemarks}
              initialExamId={resultFocusExamId}
              initialStudentId={resultFocusStudentId}
              restrictedStudentIds={
                currentUser.role === 'parent'
                  ? linkedStudents.map((s) => s.id)
                  : undefined
              }
              onRefresh={refreshData}
              onNotify={notify}
            />
          )}

          {activeTab === 'diary' && (
            <DiaryView
              currentUser={currentUser}
              staffProfile={teacherProfile}
              classes={data.classes}
              subjects={data.subjects}
              diaryEntries={data.diaryEntries}
              allowedClassIds={
                currentUser.role === 'teacher'
                  ? teacherProfile?.assignedClassIds
                  : currentUser.role === 'parent'
                  ? Array.from(new Set(linkedStudents.map((s) => s.classId)))
                  : undefined
              }
              readOnly={currentUser.role === 'parent'}
              onRefresh={refreshData}
              onNotify={notify}
            />
          )}

          {activeTab === 'announcements' && (
            <AnnouncementsView
              currentUser={currentUser}
              classes={data.classes}
              announcements={data.announcements}
              onRefresh={refreshData}
              onNotify={notify}
            />
          )}

          {activeTab === 'timetable' && (
            <TimetableView
              currentUser={currentUser}
              staffProfile={teacherProfile}
              classes={data.classes}
              subjects={data.subjects}
              staff={data.staff}
              timetables={data.timetables}
              onRefresh={refreshData}
              onNotify={notify}
            />
          )}

          {activeTab === 'users' && currentUser.role === 'admin' && (
            <UsersView
              currentUser={currentUser}
              users={data.users}
              staff={data.staff}
              students={data.students}
              resetRequests={data.resetRequests}
              onRefresh={refreshData}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && currentUser.role === 'admin' && (
            <SettingsView
              settings={data.settings}
              currentUser={currentUser}
              auditLogs={data.auditLogs}
              onSettingsUpdated={handleSettingsUpdated}
              onRefresh={refreshData}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ErpAppContent />
    </ErrorBoundary>
  );
}
