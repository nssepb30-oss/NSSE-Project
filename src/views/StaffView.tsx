import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Camera,
  KeyRound,
  X,
  Loader2,
} from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  logAudit,
  removeDocument,
  saveMediaAsset,
  upsertDocument,
} from '../lib/dataService';
import { hashPasswordOnServer } from '../lib/authApi';
import { getTodayIso, sanitizeId } from '../lib/constants';
import type {
  ClassRecord,
  EmploymentStatus,
  ErpUser,
  StaffRecord,
  SubjectRecord,
} from '../types';

interface StaffViewProps {
  currentUser: ErpUser;
  staff: StaffRecord[];
  classes: ClassRecord[];
  subjects: SubjectRecord[];
  users: ErpUser[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const EMPTY_STAFF = {
  id: '',
  staffIdCode: '',
  employeeName: '',
  fatherName: '',
  designation: 'Senior Teacher',
  qualification: '',
  mobile: '',
  email: '',
  address: '',
  joiningDate: getTodayIso(),
  assignedClassIds: [] as string[],
  assignedSectionsText: '',
  assignedSubjects: [] as string[],
  employmentStatus: 'active' as EmploymentStatus,
  photoAssetId: '',
};

export const StaffView: React.FC<StaffViewProps> = ({
  currentUser,
  staff,
  classes,
  subjects,
  users,
  onRefresh,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_STAFF });
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StaffRecord | null>(null);

  // Quick login account modal
  const [loginTarget, setLoginTarget] = useState<StaffRecord | null>(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginSaving, setLoginSaving] = useState(false);

  const photoRef = useRef<HTMLInputElement>(null);
  const [photoTarget, setPhotoTarget] = useState<StaffRecord | null>(null);
  const [photoBusyId, setPhotoBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter((s) =>
      `${s.employeeName} ${s.staffIdCode} ${s.designation} ${s.mobile || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [staff, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.staffIdCode.trim() || !form.employeeName.trim() || !form.designation.trim()) {
      onNotify('error', 'Staff ID Code, Name, and Designation are required.');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const existing = staff.find((s) => s.id === form.id);
      const record: StaffRecord = {
        id: form.id || sanitizeId(`stf_${form.staffIdCode}_${Date.now()}`),
        staffIdCode: form.staffIdCode.trim(),
        employeeName: form.employeeName.trim(),
        fatherName: form.fatherName.trim(),
        designation: form.designation.trim(),
        qualification: form.qualification.trim(),
        mobile: form.mobile.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        joiningDate: form.joiningDate,
        assignedClassIds: form.assignedClassIds,
        assignedSections: form.assignedSectionsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        assignedSubjects: form.assignedSubjects,
        employmentStatus: form.employmentStatus,
        photoAssetId: form.photoAssetId,
        userAccountId: existing?.userAccountId || '',
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await upsertDocument('staff', record);
      await logAudit({
        action: form.id ? 'Updated Staff Record' : 'Added Staff Record',
        module: 'Staff Directory',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${record.employeeName} (${record.staffIdCode})`,
      });
      await onRefresh();
      setFormOpen(false);
      onNotify('success', `Staff member "${record.employeeName}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save staff.');
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !photoTarget) return;
    setPhotoBusyId(photoTarget.id);
    try {
      const { assetId } = await saveMediaAsset({
        ownerType: 'staff',
        ownerId: photoTarget.id,
        file,
        maxWidth: 480,
        maxHeight: 560,
      });
      await upsertDocument('staff', {
        ...photoTarget,
        photoAssetId: assetId,
        updatedAt: new Date().toISOString(),
      });
      await onRefresh();
      onNotify('success', `Photo updated for ${photoTarget.employeeName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setPhotoBusyId(null);
      setPhotoTarget(null);
      if (photoRef.current) photoRef.current.value = '';
    }
  };

  const openLoginAccount = (st: StaffRecord) => {
    const linked = users.find((u) => u.id === st.userAccountId || u.linkedEntityId === st.id);
    setLoginTarget(st);
    setLoginUsername(linked?.username || st.staffIdCode.toLowerCase().replace(/[^a-z0-9_]/g, ''));
    setLoginPassword('');
  };

  const handleSaveLoginAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginTarget) return;
    const uname = loginUsername.trim();
    if (uname.length < 3) {
      onNotify('error', 'Username must be at least 3 characters.');
      return;
    }
    const existing = users.find(
      (u) => u.id === loginTarget.userAccountId || u.linkedEntityId === loginTarget.id
    );
    if (!existing && loginPassword.length < 6) {
      onNotify('error', 'Password must be at least 6 characters for new accounts.');
      return;
    }

    setLoginSaving(true);
    try {
      const now = new Date().toISOString();
      const userId = existing?.id || sanitizeId(`usr_${uname}`);
      let hash = existing?.passwordHash || '';
      let salt = existing?.passwordSalt || '';
      if (loginPassword) {
        const hashed = await hashPasswordOnServer(loginPassword);
        hash = hashed.hash;
        salt = hashed.salt;
      }

      const userDoc: ErpUser = {
        id: userId,
        username: uname,
        role: 'teacher',
        displayName: loginTarget.employeeName,
        email: loginTarget.email || '',
        linkedEntityId: loginTarget.id,
        linkedStudentIds: [],
        passwordHash: hash,
        passwordSalt: salt,
        mustChangePassword: false,
        isActive: true,
        firebaseUid: existing?.firebaseUid || '',
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await upsertDocument('erp_users', userDoc);
      await upsertDocument('staff', {
        ...loginTarget,
        userAccountId: userId,
        updatedAt: now,
      });
      await logAudit({
        action: existing ? 'Updated Teacher Login' : 'Created Teacher Login',
        module: 'Staff Directory',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `Linked login "${uname}" to ${loginTarget.employeeName}`,
      });
      await onRefresh();
      setLoginTarget(null);
      onNotify('success', `Teacher login "${uname}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save login account.');
    } finally {
      setLoginSaving(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <input
        ref={photoRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png"
        onChange={handlePhotoUpload}
        className="hidden"
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff name, ID, designation..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({ ...EMPTY_STAFF });
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer w-fit"
        >
          <Plus className="w-4 h-4" />
          Add Staff Member
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Staff ID</th>
                <th className="py-3 px-4">Designation</th>
                <th className="py-3 px-4">Assigned Classes</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Login</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No staff records found.
                  </td>
                </tr>
              ) : (
                filtered.map((st) => {
                  const linkedUser = users.find(
                    (u) => u.id === st.userAccountId || u.linkedEntityId === st.id
                  );
                  return (
                    <tr key={st.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                            <MediaImage
                              assetId={st.photoAssetId}
                              alt={st.employeeName}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">{st.employeeName}</p>
                            <p className="text-xs text-slate-500">{st.mobile || st.email || '—'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{st.staffIdCode}</td>
                      <td className="py-2.5 px-4 text-slate-700">{st.designation}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {(st.assignedClassIds || [])
                          .map((cid) => classes.find((c) => c.id === cid)?.name)
                          .filter(Boolean)
                          .join(', ') || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-semibold capitalize">
                        <span
                          className={
                            st.employmentStatus === 'active'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }
                        >
                          {st.employmentStatus.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => openLoginAccount(st)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {linkedUser ? linkedUser.username : 'Create Login'}
                        </button>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoTarget(st);
                              photoRef.current?.click();
                            }}
                            disabled={photoBusyId === st.id}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-emerald-700 cursor-pointer"
                            title="Upload Photo"
                          >
                            {photoBusyId === st.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Camera className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setForm({
                                id: st.id,
                                staffIdCode: st.staffIdCode,
                                employeeName: st.employeeName,
                                fatherName: st.fatherName || '',
                                designation: st.designation,
                                qualification: st.qualification || '',
                                mobile: st.mobile || '',
                                email: st.email || '',
                                address: st.address || '',
                                joiningDate: st.joiningDate || '',
                                assignedClassIds: st.assignedClassIds || [],
                                assignedSectionsText: (st.assignedSections || []).join(', '),
                                assignedSubjects: st.assignedSubjects || [],
                                employmentStatus: st.employmentStatus,
                                photoAssetId: st.photoAssetId || '',
                              });
                              setFormOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-sky-700 cursor-pointer"
                            title="Edit Staff"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(st)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            title="Delete Staff"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Staff Add/Edit Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {form.id ? 'Edit Staff Member' : 'Add Staff Member'}
              </h3>
              <button type="button" onClick={() => setFormOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Staff ID Code *</label>
                <input
                  required
                  value={form.staffIdCode}
                  onChange={(e) => setForm({ ...form, staffIdCode: e.target.value })}
                  placeholder="STF-001"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Employee Name *</label>
                <input
                  required
                  value={form.employeeName}
                  onChange={(e) => setForm({ ...form, employeeName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Father / Husband Name</label>
                <input
                  value={form.fatherName}
                  onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Designation *</label>
                <input
                  required
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Qualification</label>
                <input
                  value={form.qualification}
                  onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mobile</label>
                <input
                  value={form.mobile}
                  onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Joining Date</label>
                <input
                  type="date"
                  value={form.joiningDate}
                  onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Employment Status</label>
                <select
                  value={form.employmentStatus}
                  onChange={(e) =>
                    setForm({ ...form, employmentStatus: e.target.value as EmploymentStatus })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="active">Active</option>
                  <option value="on_leave">On Leave</option>
                  <option value="inactive">Inactive</option>
                  <option value="resigned">Resigned</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assigned Sections (comma separated)
                </label>
                <input
                  value={form.assignedSectionsText}
                  onChange={(e) => setForm({ ...form, assignedSectionsText: e.target.value })}
                  placeholder="A, B"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Classes</label>
                <div className="flex flex-wrap gap-1.5 p-2 border border-slate-200 rounded-lg max-h-28 overflow-y-auto">
                  {classes.map((cls) => {
                    const active = form.assignedClassIds.includes(cls.id);
                    return (
                      <button
                        key={cls.id}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            assignedClassIds: active
                              ? prev.assignedClassIds.filter((id) => id !== cls.id)
                              : [...prev.assignedClassIds, cls.id],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer border ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {cls.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Subjects</label>
                <div className="flex flex-wrap gap-1.5 p-2 border border-slate-200 rounded-lg max-h-28 overflow-y-auto">
                  {subjects.map((sub) => {
                    const active = form.assignedSubjects.includes(sub.name);
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            assignedSubjects: active
                              ? prev.assignedSubjects.filter((s) => s !== sub.name)
                              : [...prev.assignedSubjects, sub.name],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer border ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {sub.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Login Account Modal */}
      {loginTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Teacher Login Account</h3>
                <p className="text-xs text-slate-500">{loginTarget.employeeName}</p>
              </div>
              <button type="button" onClick={() => setLoginTarget(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveLoginAccount} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Username *</label>
                <input
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password {loginTarget.userAccountId ? '(leave blank to keep existing)' : '(min 6 chars) *'}
                </label>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLoginTarget(null)}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loginSaving}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                >
                  {loginSaving ? 'Saving...' : 'Save Login'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Staff Record"
        description={`Delete "${deleteTarget?.employeeName}" from the staff directory?`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleteTarget) return;
          await removeDocument('staff', deleteTarget.id);
          await onRefresh();
          setDeleteTarget(null);
          onNotify('success', 'Staff member deleted.');
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
