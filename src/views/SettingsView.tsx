import React, { useRef, useState } from 'react';
import {
  Save,
  Upload,
  RotateCcw,
  Download,
  Plus,
  Trash2,
  Loader2,
  BookOpen,
} from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import {
  DEFAULT_CAMPUS_BANNER_URL,
  DEFAULT_GRADES,
  DEFAULT_SCHOOL_LOGO_URL,
} from '../lib/constants';
import {
  exportFullBackupJson,
  resetCampusBanner,
  restoreFromBackupJson,
  saveMediaAsset,
  saveSchoolSettings,
  uploadCampusBanner,
} from '../lib/dataService';
import type {
  AuditLog,
  ErpUser,
  GradeCriterion,
  ResultTemplate,
  SchoolSettings,
} from '../types';

interface SettingsViewProps {
  settings: SchoolSettings;
  currentUser: ErpUser;
  auditLogs: AuditLog[];
  onSettingsUpdated: (settings: SchoolSettings) => void;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type SettingsTab = 'profile' | 'grading' | 'backup' | 'audit' | 'guide';

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  currentUser,
  auditLogs,
  onSettingsUpdated,
  onRefresh,
  onNotify,
}) => {
  const [tab, setTab] = useState<SettingsTab>('profile');
  const [draft, setDraft] = useState<SchoolSettings>({ ...settings });
  const [saving, setSaving] = useState(false);
  const [mediaBusy, setMediaBusy] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const logoRef = useRef<HTMLInputElement>(null);
  const sigRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);

  const handleSaveSettings = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    try {
      const updated = await saveSchoolSettings(
        draft,
        currentUser.displayName,
        currentUser.role
      );
      onSettingsUpdated(updated);
      await onRefresh();
      onNotify('success', 'School settings saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaBusy('logo');
    try {
      const { assetId } = await saveMediaAsset({
        ownerType: 'school_logo',
        ownerId: 'school',
        file,
        maxWidth: 400,
        maxHeight: 400,
      });
      const next = await saveSchoolSettings(
        { ...draft, schoolLogoAssetId: assetId },
        currentUser.displayName,
        currentUser.role
      );
      setDraft(next);
      onSettingsUpdated(next);
      onNotify('success', 'School logo updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setMediaBusy(null);
      if (logoRef.current) logoRef.current.value = '';
    }
  };

  const handleSigUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaBusy('sig');
    try {
      const { assetId } = await saveMediaAsset({
        ownerType: 'signature',
        ownerId: 'principal',
        file,
        maxWidth: 400,
        maxHeight: 160,
      });
      const next = await saveSchoolSettings(
        { ...draft, principalSignatureAssetId: assetId },
        currentUser.displayName,
        currentUser.role
      );
      setDraft(next);
      onSettingsUpdated(next);
      onNotify('success', 'Principal signature updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Signature upload failed.');
    } finally {
      setMediaBusy(null);
      if (sigRef.current) sigRef.current.value = '';
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaBusy('banner');
    try {
      const res = await uploadCampusBanner(
        file,
        draft,
        currentUser.displayName,
        currentUser.role
      );
      setDraft(res.settings);
      onSettingsUpdated(res.settings);
      onNotify('success', 'Campus banner updated across all dashboards & login screen.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Banner upload failed.');
    } finally {
      setMediaBusy(null);
      if (bannerRef.current) bannerRef.current.value = '';
    }
  };

  const handleBannerReset = async () => {
    setMediaBusy('banner');
    try {
      const next = await resetCampusBanner(
        draft,
        currentUser.displayName,
        currentUser.role
      );
      setDraft(next);
      onSettingsUpdated(next);
      onNotify('success', 'Campus banner reset to default.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setMediaBusy(null);
    }
  };

  const handleExportBackup = async () => {
    setBackupBusy(true);
    try {
      const json = await exportFullBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nsse_erp_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('success', 'Full database backup downloaded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupBusy(true);
    try {
      const raw = await file.text();
      const res = await restoreFromBackupJson(raw, currentUser.displayName, currentUser.role);
      await onRefresh();
      onNotify('success', `Restored ${res.restoredCount} records (login accounts preserved).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBackupBusy(false);
      if (restoreRef.current) restoreRef.current.value = '';
    }
  };

  const updateGrade = (idx: number, field: keyof GradeCriterion, val: string | number) => {
    const next = draft.grades.map((g, i) => (i === idx ? { ...g, [field]: val } : g));
    setDraft({ ...draft, grades: next });
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
        {(
          [
            ['profile', 'School Profile'],
            ['grading', 'Grading & Templates'],
            ['backup', 'Backup & Restore'],
            ['audit', 'Audit Logs'],
            ['guide', 'Admin Guide'],
          ] as Array<[SettingsTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
              tab === key ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* School Profile Tab */}
      {tab === 'profile' && (
        <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Official School Name *</label>
              <input required value={draft.schoolName} onChange={(e) => setDraft({ ...draft, schoolName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Academic Session *</label>
              <input required value={draft.academicSession} onChange={(e) => setDraft({ ...draft, academicSession: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Principal Name</label>
              <input value={draft.principalName || ''} onChange={(e) => setDraft({ ...draft, principalName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input value={draft.phone || ''} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input type="email" value={draft.email || ''} onChange={(e) => setDraft({ ...draft, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Campus Address</label>
              <input value={draft.address || ''} onChange={(e) => setDraft({ ...draft, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
          </div>

          {/* Live Uploads */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">School Crest Logo</p>
              <div className="w-24 h-24 rounded-xl border border-slate-200 bg-slate-50 p-1.5 overflow-hidden">
                <MediaImage assetId={draft.schoolLogoAssetId} fallbackSrc={DEFAULT_SCHOOL_LOGO_URL} alt="Logo" className="w-full h-full object-contain" />
              </div>
              <input ref={logoRef} type="file" accept="image/jpeg,image/jpg,image/png" onChange={handleLogoUpload} className="hidden" />
              <button type="button" disabled={mediaBusy === 'logo'} onClick={() => logoRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">
                {mediaBusy === 'logo' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                Upload Logo
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Principal Signature</p>
              <div className="w-40 h-20 rounded-xl border border-slate-200 bg-slate-50 p-1.5 flex items-center justify-center overflow-hidden">
                {draft.principalSignatureAssetId ? (
                  <MediaImage assetId={draft.principalSignatureAssetId} alt="Signature" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-xs text-slate-400">No signature uploaded</span>
                )}
              </div>
              <input ref={sigRef} type="file" accept="image/jpeg,image/jpg,image/png" onChange={handleSigUpload} className="hidden" />
              <button type="button" disabled={mediaBusy === 'sig'} onClick={() => sigRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">
                {mediaBusy === 'sig' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                Upload Signature
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Campus Banner / Login Background</p>
              <div className="w-full h-24 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden">
                <MediaImage assetId={draft.campusBannerAssetId} fallbackSrc={DEFAULT_CAMPUS_BANNER_URL} alt="Banner" className="w-full h-full object-cover" />
              </div>
              <input ref={bannerRef} type="file" accept="image/jpeg,image/jpg,image/png" onChange={handleBannerUpload} className="hidden" />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={mediaBusy === 'banner'} onClick={() => bannerRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">
                  {mediaBusy === 'banner' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Upload Campus Banner
                </button>
                {draft.campusBannerAssetId && (
                  <button type="button" disabled={mediaBusy === 'banner'} onClick={handleBannerReset} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer">
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Default
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-end">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60">
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save School Profile'}
            </button>
          </div>
        </form>
      )}

      {/* Grading & Templates Tab */}
      {tab === 'grading' && (
        <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Default A4 Template</label>
              <select value={draft.resultTemplate} onChange={(e) => setDraft({ ...draft, resultTemplate: e.target.value as ResultTemplate })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="classic">Classic Institutional</option>
                <option value="modern">Modern Academic</option>
                <option value="prestige">Minimal Prestige</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Passing Percentage %</label>
              <input type="number" min={0} max={100} value={draft.passingPercentage} onChange={(e) => setDraft({ ...draft, passingPercentage: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Brand Accent Color</label>
              <input type="color" value={draft.primaryColor} onChange={(e) => setDraft({ ...draft, primaryColor: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 cursor-pointer" />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-5">
              <input type="checkbox" checked={draft.showPosition} onChange={(e) => setDraft({ ...draft, showPosition: e.target.checked })} />
              Show Class Position / Rank on Cards
            </label>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Grading Criteria Scale</h3>
              <button
                type="button"
                disabled={draft.grades.length >= 15}
                onClick={() =>
                  setDraft({
                    ...draft,
                    grades: [...draft.grades, { grade: 'G', minPercentage: 0, maxPercentage: 0, remarks: '' }],
                  })
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Row
              </button>
            </div>
            <div className="space-y-2">
              {draft.grades.map((gr, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input value={gr.grade} onChange={(e) => updateGrade(idx, 'grade', e.target.value)} className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold" placeholder="Grade" />
                  <input type="number" step="0.01" value={gr.minPercentage} onChange={(e) => updateGrade(idx, 'minPercentage', Number(e.target.value))} className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs tabular-nums" placeholder="Min %" />
                  <input type="number" step="0.01" value={gr.maxPercentage} onChange={(e) => updateGrade(idx, 'maxPercentage', Number(e.target.value))} className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs tabular-nums" placeholder="Max %" />
                  <input value={gr.remarks} onChange={(e) => updateGrade(idx, 'remarks', e.target.value)} className="col-span-5 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs" placeholder="Remarks" />
                  <button type="button" onClick={() => setDraft({ ...draft, grades: draft.grades.filter((_, i) => i !== idx) })} className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
            <button type="button" onClick={() => setDraft({ ...draft, grades: DEFAULT_GRADES })} className="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer">
              Reset Default Scale
            </button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer">
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Grading & Templates'}
            </button>
          </div>
        </form>
      )}

      {/* Backup & Restore Tab */}
      {tab === 'backup' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">Full Cloud Snapshot Backup</h3>
            <p className="text-sm text-slate-600 mt-1">
              Download all school records, settings, examinations, attendance, diary entries, and uploaded media assets as a single JSON snapshot. Restoring preserves existing portal user logins.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={backupBusy} onClick={handleExportBackup} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60">
              {backupBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              Download Full Backup JSON
            </button>
            <input ref={restoreRef} type="file" accept="application/json" onChange={handleRestoreBackup} className="hidden" />
            <button type="button" disabled={backupBusy} onClick={() => restoreRef.current?.click()} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-800 text-sm font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-60">
              <Upload className="w-4 h-4" />
              Restore from Backup JSON
            </button>
          </div>
        </div>
      )}

      {/* Audit Logs Tab */}
      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="max-h-[540px] overflow-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-slate-600 font-semibold">
                <tr>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Module</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">No audit entries yet.</td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('en-GB')}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-700">{log.module}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{log.action}</td>
                      <td className="py-2.5 px-4 text-slate-600">{log.actorName} ({log.actorRole})</td>
                      <td className="py-2.5 px-4 text-slate-600">{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin Guide Tab */}
      {tab === 'guide' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-sm text-slate-700 leading-relaxed">
          <div className="flex items-center gap-2 text-emerald-800 font-bold text-base">
            <BookOpen className="w-5 h-5" />
            Administrator Setup &amp; Operations Guide
          </div>
          <ol className="list-decimal list-inside space-y-2.5">
            <li><strong>Initial Login:</strong> Connect the school Google Workspace, sign in with <code>admin / admin</code>, and immediately set a strong administrator password.</li>
            <li><strong>School Profile &amp; Branding:</strong> Upload the official school logo, principal signature, and campus banner under School Profile. Banners sync live across all portals.</li>
            <li><strong>Classes &amp; Subjects:</strong> Create all academic classes, sections, and subjects in <em>Classes &amp; Subjects</em> before importing students.</li>
            <li><strong>Bulk Student Import:</strong> Download the Columns A–G Excel template from <em>Students</em> (no photos inside Excel). Upload student photographs separately via the camera icon on each student row.</li>
            <li><strong>Staff &amp; Parent Accounts:</strong> Add teachers in <em>Staff Directory</em> and click <em>Create Login</em> to issue credentials. Link parent accounts to one or multiple children in <em>User Accounts</em>.</li>
            <li><strong>Exams &amp; Result Cards:</strong> Create examinations, enter subject-wise marks, save teacher remarks, and print or download single/bulk A4 PDF Progress Report Cards.</li>
            <li><strong>Backups:</strong> Regularly download the JSON snapshot under <em>Backup &amp; Restore</em> for safe offline archival.</li>
          </ol>
        </div>
      )}
    </div>
  );
};
