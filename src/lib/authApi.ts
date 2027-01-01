import React, { useState } from 'react';
import {
  ShieldCheck,
  GraduationCap,
  Users,
  Eye,
  EyeOff,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  KeyRound,
} from 'lucide-react';
import { signInWithEmailAndPassword, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  DEFAULT_CAMPUS_BANNER_URL,
  DEFAULT_SCHOOL_LOGO_URL,
  OFFICIAL_SCHOOL_NAME,
} from '../lib/constants';
import { loadCampusBannerPreview } from '../lib/imageUtils';
import { MediaImage } from '../components/MediaImage';
import { upsertDocument, logAudit } from '../lib/dataService';
import type { PasswordResetRequest, SchoolSettings, UserRole } from '../types';

interface LoginViewProps {
  firebaseUser: User | null;
  authLoading: boolean;
  settings: SchoolSettings;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onPortalLogin: (params: {
    role: UserRole;
    username: string;
    password: string;
  }) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const ROLE_TABS: { role: UserRole; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { role: 'admin', label: 'Admin Portal', icon: ShieldCheck },
  { role: 'teacher', label: 'Staff / Teacher', icon: GraduationCap },
  { role: 'parent', label: 'Parent Portal', icon: Users },
];

export const LoginView: React.FC<LoginViewProps> = ({
  firebaseUser,
  authLoading,
  settings,
  onGoogleSignIn,
  onGoogleSignOut,
  onPortalLogin,
  onNotify,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  // Forgot password modal
  const [forgotOpen, setForgotOpen] = useState(false);
  const [fpRole, setFpRole] = useState<UserRole>('teacher');
  const [fpUsername, setFpUsername] = useState('');
  const [fpContact, setFpContact] = useState('');
  const [fpNote, setFpNote] = useState('');
  const [fpBusy, setFpBusy] = useState(false);

  const previewBanner = loadCampusBannerPreview() || DEFAULT_CAMPUS_BANNER_URL;
  const schoolName = settings.schoolName || OFFICIAL_SCHOOL_NAME;

  const handleGoogleConnect = async () => {
    setError('');
    setGoogleBusy(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!firebaseUser) {
      setError('Please complete Step 1: connect the school workspace with Google first.');
      return;
    }
    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid username or password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      onNotify('error', 'Please sign in with Google first to submit a password reset request.');
      return;
    }
    if (!fpUsername.trim()) {
      onNotify('error', 'Please enter your username.');
      return;
    }
    setFpBusy(true);
    try {
      const reqId = `reset_${Date.now()}`;
      const record: PasswordResetRequest = {
        id: reqId,
        username: fpUsername.trim().slice(0, 80),
        role: fpRole,
        contactInfo: fpContact.trim().slice(0, 120),
        note: fpNote.trim().slice(0, 400),
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      await upsertDocument('password_reset_requests', record);
      await logAudit({
        action: 'Password Reset Requested',
        module: 'Auth',
        severity: 'warning',
        actorName: fpUsername.trim(),
        actorRole: fpRole,
        details: `Submitted password reset request for ${fpRole} account "${fpUsername.trim()}"`,
      });
      onNotify('success', 'Password reset request submitted. The Admin will review it shortly.');
      setForgotOpen(false);
      setFpUsername('');
      setFpContact('');
      setFpNote('');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to submit reset request.');
    } finally {
      setFpBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center overflow-hidden bg-slate-900">
      {/* Full-bleed live campus banner background */}
      <MediaImage
        assetId={settings.campusBannerAssetId || undefined}
        fallbackSrc={previewBanner}
        alt={`${schoolName} campus building`}
        className="absolute inset-0 w-full h-full object-cover object-[center_20%]"
      />
      {/* Balanced emerald-slate gradient scrim */}
      <div className="absolute inset-0 bg-gradient-to-br from-slate-950/82 via-emerald-950/68 to-slate-950/78" />

      {/* Main Content Grid */}
      <div className="relative z-10 w-full max-w-6xl mx-auto px-5 py-10 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Hero Branding */}
        <div className="lg:col-span-7 text-white space-y-6">
          <div className="inline-flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl bg-white p-1.5 shadow-xl shrink-0">
              <MediaImage
                assetId={settings.schoolLogoAssetId || undefined}
                fallbackSrc={DEFAULT_SCHOOL_LOGO_URL}
                alt="School Crest Logo"
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
            <div>
              <p className="text-xs font-semibold tracking-wider text-emerald-300 uppercase">
                Academic Session {settings.academicSession || '2026–2027'}
              </p>
              <p className="text-sm text-emerald-100/90 mt-0.5">
                Official School Management System
              </p>
            </div>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-balance drop-shadow-sm">
            {schoolName}
          </h1>

          <p className="text-base sm:text-lg text-slate-100/90 max-w-2xl leading-relaxed">
            Centralized, cloud-synchronized school ERP for student enrollment, daily attendance, examinations, A4 PDF progress report cards, student diary, timetables, and school notices.
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-emerald-100/95 font-medium pt-1">
            <span>Admin Portal</span>
            <span aria-hidden="true" className="text-emerald-400">·</span>
            <span>Teacher Portal</span>
            <span aria-hidden="true" className="text-emerald-400">·</span>
            <span>Parent Portal</span>
            <span aria-hidden="true" className="text-emerald-400">·</span>
            <span>Cloud Synchronized</span>
          </div>
        </div>

        {/* Right Elevated Frosted Login Card */}
        <div className="lg:col-span-5">
          <div className="bg-white/95 backdrop-blur-md shadow-2xl rounded-2xl border border-white/60 p-6 sm:p-7 space-y-5">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Portal Sign In</h2>
              <p className="text-sm text-slate-500 mt-1">
                Connect your Google workspace and enter your portal credentials.
              </p>
            </div>

            {/* Step 1: Google Workspace Connection */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Step 1 — Connect School Workspace
                </span>
                {firebaseUser && (
                  <button
                    type="button"
                    onClick={onGoogleSignOut}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                )}
              </div>

              {authLoading ? (
                <div className="flex items-center gap-2 text-sm text-slate-500 py-1.5">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  Checking workspace connection...
                </div>
              ) : firebaseUser ? (
                <div className="flex items-center gap-2.5 text-sm text-emerald-800 bg-emerald-50/80 border border-emerald-200/80 rounded-lg px-3 py-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate font-medium">{firebaseUser.email}</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleGoogleConnect}
                  disabled={googleBusy}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-800 text-sm font-semibold hover:bg-slate-50 hover:border-slate-400 transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
                >
                  {googleBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                  ) : (
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                      />
                    </svg>
                  )}
                  Continue with Google
                </button>
              )}
            </div>

            {/* Role Switcher Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
              {ROLE_TABS.map(({ role, label, icon: Icon }) => {
                const active = selectedRole === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      setSelectedRole(role);
                      setError('');
                    }}
                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-emerald-800 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-emerald-700' : 'text-slate-400'}`} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Step 2: Portal Credentials Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="text-xs font-semibold text-slate-700">
                Step 2 — Portal Credentials
              </div>

              {error && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label htmlFor="erp-username" className="block text-xs font-medium text-slate-700 mb-1">
                  Username
                </label>
                <input
                  id="erp-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={
                    selectedRole === 'admin'
                      ? 'Enter admin username'
                      : selectedRole === 'teacher'
                      ? 'Enter teacher username'
                      : 'Enter parent username'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600 transition-all"
                />
              </div>

              <div>
                <label htmlFor="erp-password" className="block text-xs font-medium text-slate-700 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="erp-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                {selectedRole === 'admin' ? (
                  <span className="text-slate-500 font-mono">
                    Initial setup: admin / admin
                  </span>
                ) : (
                  <span className="text-slate-500">Provided by school office</span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFpRole(selectedRole);
                    setFpUsername(username);
                    setForgotOpen(true);
                  }}
                  className="font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting || !firebaseUser}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Sign In to{' '}
                {selectedRole === 'admin'
                  ? 'Admin Portal'
                  : selectedRole === 'teacher'
                  ? 'Teacher Portal'
                  : 'Parent Portal'}
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 animate-fade-in">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Request Password Reset</h3>
                  <p className="text-xs text-slate-500">Sent to the School Administrator queue.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetRequest} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Portal Role</label>
                <select
                  value={fpRole}
                  onChange={(e) => setFpRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="admin">Admin Portal</option>
                  <option value="teacher">Staff / Teacher</option>
                  <option value="parent">Parent Portal</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Username *</label>
                <input
                  type="text"
                  required
                  value={fpUsername}
                  onChange={(e) => setFpUsername(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  placeholder="Enter your portal username"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone / Contact (optional)</label>
                <input
                  type="text"
                  value={fpContact}
                  onChange={(e) => setFpContact(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  placeholder="e.g. 0300-1234567"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Note (optional)</label>
                <textarea
                  rows={2}
                  value={fpNote}
                  onChange={(e) => setFpNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm resize-none"
                  placeholder="Additional details for administrator"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setForgotOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={fpBusy}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {fpBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
                  معذرت، یہ رہا آپ کا مکمل کوڈ جو تمام پرانی API کالز ہٹا کر فائر بیس کے مطابق ترتیب دیا گیا ہے۔
import type { UserRole } from '../types';
import { signInWithEmailAndPassword, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';

let inMemorySessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

export async function loginWithEmailAndPassword(params: {
  username: string;
  password: string;
}): Promise<{ user: User }> {
  const userCredential = await signInWithEmailAndPassword(auth, params.username, params.password);

  // Token generation is handled by Firebase Auth directly
  return { user: userCredential.user };
}
    </div>
  );
};
